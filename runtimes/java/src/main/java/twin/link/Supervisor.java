package twin.link;

import static java.nio.charset.StandardCharsets.US_ASCII;
import static twin.link.Protocol.Action;
import static twin.link.Protocol.State;

import java.io.IOException;
import java.util.UUID;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/** One client, one leased child, one outstanding callback. No wall clock enters a snapshot. */
final class Supervisor {
    static final String VERSION = "0.4.0";
    private Program program;
    private final Project project;
    private String compiledDigest;
    private State state = State.CLOSED;
    private String session;
    private int seq, tick;
    private long opened, touched;
    private Process child;

    String version() { return project == null ? VERSION : "0.5.3"; }
    int requestLimit() { return project == null ? Protocol.MAX_REQUEST : 8192; }

    Supervisor(Program program, Project project) {
        this.project = project;
        this.program = program;
    }

    synchronized void expire() {
        long now = System.nanoTime();
        if (state != State.CLOSED && (now - touched >= TimeUnit.SECONDS.toNanos(5)
                || now - opened >= TimeUnit.SECONDS.toNanos(120)
                || (child != null && !child.isAlive()))) close();
    }

    synchronized void close() {
        state = State.CLOSED;
        session = null;
        Program.kill(child);
        child = null;
        discardBuild();
    }

    private void discardBuild() {
        if (project == null || program == null) return;
        try {
            program.close();
        } catch (IOException error) {
            System.err.println(error.getMessage());
        }
        compiledDigest = null;
        program = null;
    }

    private String compile(String name, String digest) throws Exception {
        discardBuild();
        var snapshot = project.scan();
        Protocol.check(snapshot.digest().equals(digest), "Sources changed. List again before compiling");
        var candidate = snapshot.modes().get(name);
        Protocol.check(candidate != null && !candidate.disabled(), "Unknown or disabled class");
        program = Program.build(name, candidate.file(), snapshot.sources());
        compiledDigest = digest;
        return "compiled " + digest;
    }

    synchronized String handle(String line) {
        expire();
        boolean v2 = project != null;
        var request = v2 ? Protocol.project(line) : Protocol.parse(line);
        String header = v2 ? "2" + request.header().substring(1) : request.header();
        if (request.action() == Action.hello) {
            Protocol.check(state == State.CLOSED, "Link already in use");
            session = UUID.randomUUID().toString().replace("-", "");
            opened = touched = System.nanoTime();
            seq = tick = 0;
            state = State.CONNECTED;
            if (v2) return "2 " + session + " 0 hello 0 " + version()
                    + " 120 iterative,linear,pause,step,simulationTime,gamepad2,describe,ftc-0.4.1,pedro1-3.0.1";
            return "1 " + session + " 0 hello 0 " + VERSION + " " + program.name();
        }
        Protocol.check(request.session().equals(session), "Stale session");
        try {
            Protocol.check(request.seq() == seq + 1 && request.tick() == tick, "Stale sequence or tick");
            State next = request.next(state);
            String reply = header;
            switch (request.action()) {
                case describe -> reply += " " + project.description();
                case list -> reply += " " + project.scan().listing();
                case compile -> reply += " " + compile(request.program(), line.split(" ")[6]);
                case heartbeat, disconnect -> { /* No worker execution. */ }
                default -> {
                    if (request.action() == Action.init) {
                        Protocol.check(program != null && program.name().equals(request.program()), "Unauthorized OpMode");
                        if (v2) Protocol.check(project.scan().digest().equals(compiledDigest),
                                "Sources changed. Recompile before INIT");
                        child = program.launch();
                    }
                    String result = callback(line);
                    if (result.startsWith("error ") || result.startsWith("ok completed ")) {
                        close();
                        return header + " " + result;
                    }
                    Protocol.check(result.startsWith("ok "), "Invalid worker reply");
                    reply += " " + result;
                }
            }
            seq++;
            if (request.action() == Action.loop) tick++;
            touched = System.nanoTime();
            state = next;
            if (state == State.CLOSED) close();
            return reply;
        } catch (Exception error) {
            close();
            String detail = error instanceof TimeoutException ? "JVM watchdog timeout" : error.toString();
            String code = error instanceof TimeoutException ? "watchdog"
                    : request.action() == Action.compile ? "compile"
                    : error instanceof IOException ? "process" : "protocol";
            return header + " error " + (v2 ? code + " " : "") + Protocol.encode(detail);
        }
    }

    private String callback(String line) throws Exception {
        Process process = child;
        var task = new FutureTask<>(() -> {
            var out = process.getOutputStream();
            out.write((line + "\n").getBytes(US_ASCII));
            out.flush();
            return Protocol.line(process.getInputStream(), Protocol.MAX_REPLY - 128);
        });
        Thread.startVirtualThread(task);
        try {
            return task.get(1500, TimeUnit.MILLISECONDS);
        } catch (java.util.concurrent.ExecutionException error) {
            throw new IOException("Child JVM failed: " + error.getCause());
        } finally {
            task.cancel(true);
        }
    }
}

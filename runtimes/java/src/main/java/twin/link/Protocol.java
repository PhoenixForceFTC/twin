package twin.link;

import static java.nio.charset.StandardCharsets.UTF_8;

import java.io.IOException;
import java.io.InputStream;
import java.util.Base64;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Version 1 has a fixed layout for four encoder motors in FL, FR, RL, RR order. */
final class Protocol {
    static final int MAX_REQUEST = 1024;
    static final int MAX_REPLY = 12288;
    static final String PROGRAM = "[a-zA-Z_][a-zA-Z0-9_]*(\\.[a-zA-Z_][a-zA-Z0-9_]*)*";

    enum Action { hello, describe, list, compile, init, init_loop, start, loop, stop, heartbeat, disconnect }
    enum State { CONNECTED, INITIALIZED, RUNNING, CLOSED }

    record Snapshot(int[] ticks, float leftX, float leftY, float rightX) {}
    record Request(String session, int seq, Action action, int tick, String program,
                   List<String> names, Snapshot snapshot) {
        String header() {
            return "1 " + session + " " + seq + " " + action + " " + tick;
        }

        State next(State state) {
            if (state == State.CLOSED) throw new IllegalStateException("Session closed");
            return switch (action) {
                case describe, list, compile -> require(state, State.CONNECTED, State.CONNECTED);
                case init -> require(state, State.CONNECTED, State.INITIALIZED);
                case init_loop -> require(state, State.INITIALIZED, state);
                case start -> require(state, State.INITIALIZED, State.RUNNING);
                case loop -> require(state, State.RUNNING, state);
                case stop -> {
                    if (state == State.CONNECTED) throw new IllegalStateException("Stop before init");
                    yield State.CLOSED;
                }
                case heartbeat -> state;
                case disconnect -> State.CLOSED;
                case hello -> throw new IllegalStateException("Already connected");
            };
        }

        private State require(State current, State expected, State next) {
            if (current != expected) throw new IllegalStateException(action + " during " + current);
            return next;
        }
    }

    static void check(boolean ok, String message) {
        if (!ok) throw new IllegalArgumentException(message);
    }

    static int count(String field) {
        check(field.matches("0|[1-9][0-9]{0,8}"), "Invalid count");
        return Integer.parseInt(field);
    }

    static float axis(String field) {
        check(field.matches("-?(0|[1-9][0-9]*)(\\.[0-9]+)?([eE][+-]?[0-9]+)?"), "Invalid axis");
        double n = Double.parseDouble(field);
        check(Math.abs(n) <= 1, "Axis outside [-1,1]");
        return (float) n;
    }

    static Request project(String line) {
        check(line.length() <= 8192 && line.matches("[!-~]+( [!-~]+)*+"), "Invalid project frame");
        String[] f = line.split(" ");
        check(f.length >= 5 && f[0].equals("2"), "Expected protocol 2");
        Action action = Action.valueOf(f[3]);
        int seq = count(f[2]), tick = count(f[4]);
        if (action == Action.hello) check(f[1].equals("-") && seq == 0 && tick == 0, "Invalid hello");
        else check(f[1].matches("[a-f0-9]{32}") && seq > 0, "Invalid session or sequence");
        switch (action) {
            case hello, describe, list, heartbeat, disconnect -> check(f.length == 5, "Unexpected payload");
            case compile -> check(f.length == 7 && f[5].length() <= 128 && f[5].matches(PROGRAM)
                    && f[6].matches("[0-9a-f]{64}"), "Expected discovered class and source digest");
            case init -> check(f.length >= 6 && f[5].length() <= 128 && f[5].matches(PROGRAM), "Expected class");
            default -> check(f.length > 5, "Missing hardware snapshot");
        }
        return new Request(f[1], seq, action, tick, f.length > 5 ? f[5] : null, List.of(), null);
    }

    static Request parse(String line) {
        check(line.length() <= MAX_REQUEST && line.matches("[ -~]+"), "Invalid frame");
        String[] f = line.split(" ", -1);
        check(f.length >= 5 && f[0].equals("1"), "Expected protocol 1");
        Action action = Action.valueOf(f[3]);
        check(action != Action.describe && action != Action.list && action != Action.compile, "Project commands require protocol 2");
        int seq = count(f[2]), tick = count(f[4]);
        if (action == Action.hello) {
            check(f[1].equals("-") && seq == 0 && tick == 0, "Invalid hello");
        } else {
            check(f[1].matches("[a-f0-9]{32}") && seq > 0, "Invalid session or sequence");
        }
        String program = null;
        List<String> names = List.of();
        Snapshot snapshot = null;
        switch (action) {
            case init -> {
                check(f.length == 10 && tick == 0 && f[5].length() <= 128
                        && f[5].matches(PROGRAM), "Invalid selection");
                program = f[5];
                names = List.of(f[6], f[7], f[8], f[9]);
                Set<String> known = new HashSet<>(Set.of("imu"));
                for (String name : names) {
                    check(name.matches("[a-zA-Z][\\w.-]{0,31}") && known.add(name),
                            "Invalid or duplicate drive name");
                }
                snapshot = new Snapshot(new int[4], 0, 0, 0);
            }
            case init_loop, start, loop, stop -> {
                check(f.length == 12, "Incomplete snapshot");
                int[] ticks = new int[4];
                for (int i = 0; i < 4; i++) {
                    check(f[i + 5].matches("-?(0|[1-9][0-9]{0,9})"), "Invalid encoder count");
                    ticks[i] = Integer.parseInt(f[i + 5]);
                    check(ticks[i] != Integer.MIN_VALUE, "Encoder sign would overflow");
                }
                snapshot = new Snapshot(ticks, axis(f[9]), axis(f[10]), axis(f[11]));
            }
            default -> check(f.length == 5, "Unexpected payload");
        }
        return new Request(f[1], seq, action, tick, program, names, snapshot);
    }

    static String encode(String s) {
        return s.isEmpty() ? "-" : Base64.getEncoder().encodeToString(s.getBytes(UTF_8));
    }

    static String line(InputStream in, int max) throws IOException {
        StringBuilder text = new StringBuilder();
        while (true) {
            int b = in.read();
            if (b == '\n') return text.toString();
            if (b < 0) throw new IOException("Child JVM exited without a reply");
            if (text.length() >= max || b < 32 || b > 126) throw new IOException("Bad JVM frame");
            text.append((char) b);
        }
    }
}

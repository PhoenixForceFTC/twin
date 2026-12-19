package twin.link;

import static java.nio.charset.StandardCharsets.UTF_8;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.Disabled;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.eventloop.opmode.OpMode;
import com.qualcomm.robotcore.eventloop.opmode.TeleOp;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.Gamepad;
import com.qualcomm.robotcore.hardware.HardwareMap;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.PrintStream;
import java.util.HashMap;
import java.util.Map;

/** Only this process loads the authorized class. Keep protocol pipes separate from user logs. */
public final class Worker {
    private final Motor[] motors = {new Motor(), new Motor(), new Motor(), new Motor()};
    private final Display display = new Display();
    private final Gamepad pad = new Gamepad();
    private OpMode op;
    private ProjectHardware hardware;

    private void load(Protocol.Request init) throws ReflectiveOperationException {
        Class<? extends OpMode> type = Class.forName(init.program(), false, Worker.class.getClassLoader()).asSubclass(OpMode.class);
        Protocol.check(type.isAnnotationPresent(TeleOp.class) ^ type.isAnnotationPresent(Autonomous.class),
                "Select exactly one @TeleOp or @Autonomous");
        Protocol.check(!type.isAnnotationPresent(Disabled.class), "Disabled OpMode");
        Protocol.check(hardware != null || !LinearOpMode.class.isAssignableFrom(type), "LinearOpMode requires project mode");
        Map<String, DcMotor> drive = new HashMap<>();
        if (hardware == null) {
            for (int i = 0; i < 4; i++) drive.put(init.names().get(i), motors[i]);
        }
        op = type.getConstructor().newInstance();
        op.hardwareMap = hardware == null ? new HardwareMap(drive) : hardware.map();
        op.telemetry = display;
        op.gamepad1 = hardware == null ? pad : hardware.first;
        if (hardware != null) op.gamepad2 = hardware.second;
    }

    String invoke(Protocol.Request request) throws ReflectiveOperationException {
        if (request.action() == Protocol.Action.init) load(request);
        var snapshot = request.snapshot();
        for (int i = 0; i < 4; i++) motors[i].ticks = snapshot.ticks()[i];
        pad.left_stick_x = snapshot.leftX();
        pad.left_stick_y = snapshot.leftY();
        pad.right_stick_x = snapshot.rightX();
        dispatch(request);
        StringBuilder batch = new StringBuilder();
        for (Motor motor : motors) {
            if (request.action() == Protocol.Action.stop) motor.setPower(0);
            batch.append(motor.getPower()).append(' ')
                    .append(motor.getDirection() == DcMotor.Direction.FORWARD ? "1 " : "-1 ");
        }
        return batch + Protocol.encode(display.collect());
    }

    private String project(Protocol.Request request, String line) throws ReflectiveOperationException {
        boolean init = request.action() == Protocol.Action.init;
        var fields = new ProjectHardware.Fields(line, init);
        if (init) hardware = new ProjectHardware(fields, motors);
        hardware.read(fields);
        if (init) load(request);
        dispatch(request);
        String status = request.action() == Protocol.Action.stop ? "stopped"
                : op instanceof LinearOpMode linear && linear.twinFinished() ? "completed" : "active";
        return hardware.batch(status, display);
    }

    private void dispatch(Protocol.Request request) {
        SimClock.tick = request.tick();
        op.time = request.tick() / 120.0;
        switch (request.action()) {
            case init -> op.init();
            case init_loop -> op.init_loop();
            case start -> op.start();
            case loop -> op.loop();
            case stop -> op.stop();
            default -> throw new IllegalArgumentException("Expected a lifecycle callback");
        }
    }

    public static void main(String[] args) throws Exception {
        // A broken pipe alone cannot interrupt a user callback that never returns.
        ProcessHandle.current().parent().orElseThrow().onExit()
                .thenRun(() -> Runtime.getRuntime().halt(1));
        var input = System.in;
        var output = System.out;
        System.setIn(InputStream.nullInputStream());
        ByteArrayOutputStream log = new ByteArrayOutputStream(1024);
        PrintStream capture = new PrintStream(new OutputStream() {
            public void write(int b) {
                if (log.size() < 1024) log.write(b);
            }
            public void write(byte[] bytes, int start, int len) {
                log.write(bytes, start, Math.min(len, 1024 - log.size()));
            }
        }, true, UTF_8);
        System.setOut(capture);
        System.setErr(capture);
        Worker worker = new Worker();
        while (true) {
            String line = Protocol.line(input, 8192);
            boolean project = line.startsWith("2 ");
            try {
                var request = project ? Protocol.project(line) : Protocol.parse(line);
                String batch = project ? worker.project(request, line) : worker.invoke(request);
                output.print("ok " + batch + " " + Protocol.encode(log.toString(UTF_8)) + "\n");
                output.flush();
                log.reset();
                if (request.action() == Protocol.Action.stop) return;
            } catch (Throwable error) {
                Throwable cause = error.getCause() == null ? error : error.getCause();
                StringBuilder trace = new StringBuilder(cause.toString());
                for (StackTraceElement frame : cause.getStackTrace()) {
                    if (trace.length() >= 1024) break;
                    trace.append("\n  at ").append(frame);
                    if (!project) break;
                }
                String detail = trace.toString();
                String message = detail.substring(0, Math.min(detail.length(), 1024));
                String code = cause instanceof HardwareMap.MappingException ? "mapping" : "exception";
                output.print("error " + (project ? code + " " : "") + Protocol.encode(message) + "\n");
                output.flush();
                return;
            }
        }
    }
}

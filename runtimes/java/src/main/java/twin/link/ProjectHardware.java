package twin.link;

import com.qualcomm.robotcore.hardware.*;
import java.util.*;

import static twin.link.Protocol.check;

/** Hardware bound once in INIT. Subsequent frames carry only values in the bound order. */
final class ProjectHardware {
    private final Map<String, Object> devices = new LinkedHashMap<>();
    private final Devices.Heading imu = new Devices.Heading();
    private final List<JointServo> servos = new ArrayList<>();
    private final List<Devices.Distance> ranges = new ArrayList<>();
    private final List<Devices.Touch> pads = new ArrayList<>();
    private final Motor[] motors;
    final Gamepad first = new Gamepad(), second = new Gamepad();

    static final class Fields {
        private final String[] tokens;
        private int index;
        Fields(String line, boolean init) {
            tokens = line.split(" ");
            index = init ? 6 : 5;
        }
        String next() {
            check(index < tokens.length, "Incomplete device frame");
            return tokens[index++];
        }
        int integer(int min, int max) {
            String text = next();
            check(text.matches("-?(0|[1-9][0-9]{0,9})"), "Expected integer");
            int value = Integer.parseInt(text);
            check(value >= min && value <= max, "Integer outside device range");
            return value;
        }
        double number(double min, double max) {
            String text = next();
            check(text.matches("-?([0-9]+)(\\.[0-9]+)?([eE][+-]?[0-9]+)?"), "Expected number");
            double value = Double.parseDouble(text);
            check(value >= min && value <= max, "Number outside device range");
            return value;
        }
        boolean more() { return index < tokens.length; }
        void end() { check(index == tokens.length, "Unexpected device fields"); }
    }

    private void bind(String name, Object device) {
        check(name.matches("[a-zA-Z][\\w.-]{0,31}") && devices.putIfAbsent(name, device) == null,
                "Invalid or duplicate device " + name);
    }

    ProjectHardware(Fields fields, Motor[] motors) {
        this.motors = motors;
        bind("imu", imu);
        int ticks = fields.integer(1, 100000);
        double limit = fields.number(1, 2000) * ticks / (2 * Math.PI);
        var zero = DcMotor.ZeroPowerBehavior.valueOf(fields.next());
        for (Motor motor : motors) {
            motor.configure(limit, zero);
            bind(fields.next(), motor);
        }
        for (int n = fields.integer(0, 12); n > 0; n--) {
            String name = fields.next();
            var servo = new JointServo(fields.number(0, 1));
            bind(name, servo);
            servos.add(servo);
        }
        for (int n = fields.integer(0, 12); n > 0; n--) {
            var probe = new Devices.Distance();
            bind(fields.next(), probe);
            ranges.add(probe);
        }
        for (int n = fields.integer(0, 12); n > 0; n--) {
            var probe = new Devices.Touch();
            bind(fields.next(), probe);
            pads.add(probe);
        }
        check(ranges.size() + pads.size() <= 12, "Too many probes");
    }

    HardwareMap map() { return new HardwareMap(devices); }

    void read(Fields fields) {
        for (Motor motor : motors) {
            motor.ticks = fields.integer(-Integer.MAX_VALUE, Integer.MAX_VALUE);
            motor.velocity = fields.number(-1e9, 1e9);
        }
        imu.yaw = fields.number(-1e12, 1e12);
        imu.rate = fields.number(-1e6, 1e6);
        for (var probe : ranges) {
            double m = fields.number(-1, 100);
            check(m == -1 || m >= 0, "Invalid range");
            probe.meters = m == -1 ? null : m;
        }
        for (var pad : pads) pad.pressed = fields.integer(0, 1) == 1;
        gamepad(first, fields);
        gamepad(second, fields);
        check(first.id < 0 || first.id != second.id, "Duplicate gamepad");
        PedroBridge.read(fields);
        fields.end();
    }

    private static void gamepad(Gamepad p, Fields f) {
        p.id = f.integer(-1, Integer.MAX_VALUE);
        p.left_stick_x = Protocol.axis(f.next());
        p.left_stick_y = Protocol.axis(f.next());
        p.right_stick_x = Protocol.axis(f.next());
        p.right_stick_y = Protocol.axis(f.next());
        p.left_trigger = (float) f.number(0, 1);
        p.right_trigger = (float) f.number(0, 1);
        int buttons = f.integer(0, 16383);
        check(p.id != -1 || (buttons == 0 && p.left_stick_x == 0 && p.left_stick_y == 0
                && p.right_stick_x == 0 && p.right_stick_y == 0 && p.left_trigger == 0
                && p.right_trigger == 0), "Disconnected gamepad must be neutral");
        p.a = (buttons & 1) != 0;
        p.b = (buttons & 2) != 0;
        p.x = (buttons & 4) != 0;
        p.y = (buttons & 8) != 0;
        p.left_bumper = (buttons & 16) != 0;
        p.right_bumper = (buttons & 32) != 0;
        p.dpad_up = (buttons & 64) != 0;
        p.dpad_down = (buttons & 128) != 0;
        p.dpad_left = (buttons & 256) != 0;
        p.dpad_right = (buttons & 512) != 0;
        p.start = (buttons & 1024) != 0;
        p.back = (buttons & 2048) != 0;
        p.left_stick_button = (buttons & 4096) != 0;
        p.right_stick_button = (buttons & 8192) != 0;
    }

    String batch(String status, Display display) {
        var out = new StringBuilder(status);
        for (var m : motors) {
            out.append(' ').append(status.equals("active") ? m.command() : 0)
                    .append(' ').append(m.getZeroPowerBehavior());
        }
        for (var servo : servos) out.append(' ').append(servo.target);
        return out.append(' ').append(display.packet()).toString();
    }
}

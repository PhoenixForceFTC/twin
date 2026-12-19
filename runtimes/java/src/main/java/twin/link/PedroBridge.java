package twin.link;

import com.pedropathing.algorithm.Foresight;
import com.pedropathing.algorithm.ForesightConfig;
import com.pedropathing.controllers.Controller;
import com.pedropathing.drivetrain.*;
import com.pedropathing.follower.Follower;
import com.pedropathing.localization.*;
import com.pedropathing.math.*;
import com.pedropathing.paths.*;
import com.pedropathing.paths.curves.Line;
import com.pedropathing.paths.curves.bezier.BezierCurve;
import com.qualcomm.robotcore.hardware.DcMotorEx;
import java.util.Map;
import static twin.link.Protocol.check;

/** One worker per run. The project client converts SI to Pedro inches and radians. */
public final class PedroBridge {
    private PedroBridge() {}
    private static Path planned;
    private static volatile MotionState sample;
    private static String source;

    static void read(ProjectHardware.Fields f) {
        if (!f.more() && planned == null) return;
        check(f.next().equals("pedro1"), "Missing Pedro localization");
        if (planned == null) {
            source = f.next();
            check(source.equals("ideal") || source.equals("encoders"), "Unknown localization source");
            Pose start = waypoint(f);
            Path[] paths = new Path[f.integer(1, 8)];
            for (int i = 0; i < paths.length; i++) {
                Pose[] points = new Pose[f.integer(0, 2) + 2];
                points[0] = start;
                for (int j = 1; j < points.length - 1; j++)
                    points[j] = new Pose(f.number(-300, 300), f.number(-300, 300));
                Pose end = waypoint(f);
                points[points.length - 1] = end;
                var path = new AtomicPath(points.length == 2 ? new Line(start, end) : new BezierCurve(points));
                paths[i] = f.integer(0, 1) == 1 ? path.linear(start, end) : path.constant(start);
                start = end;
            }
            planned = paths.length == 1 ? paths[0] : new CompoundPath(paths);
        }
        sample = MotionState.ofVelocity(
                new Pose(f.number(-1e7, 1e7), f.number(-1e7, 1e7), f.number(-Math.PI, Math.PI)),
                new Velocity(f.number(-1e6, 1e6), f.number(-1e6, 1e6), f.number(-1e6, 1e6)));
    }

    private static Pose waypoint(ProjectHardware.Fields f) {
        return new Pose(f.number(-300, 300), f.number(-300, 300), f.number(-Math.PI, Math.PI));
    }
    public static Path plan() {
        if (planned == null) throw new IllegalStateException("Configure a Pedro plan and localization before INIT");
        return planned;
    }
    public static String localization() { plan(); return source; }
    public static Localizer localizer() {
        plan();
        return new Localizer() {
            public MotionState state() { return sample; }
            public void update() {} // ProjectHardware refreshes once before each callback.
            public void reset() { throw new UnsupportedOperationException("Reset the Link session"); }
            public void setPose(Pose p) { throw new UnsupportedOperationException("Use the scenario start pose"); }
        };
    }

    /** Illustrative tuning for the 1.8 m/s starter. All dimensional values here use inches. */
    public static Follower follower(DcMotorEx fl, DcMotorEx fr, DcMotorEx rl, DcMotorEx rr) {
        var config = new ForesightConfig(c -> {
            double vmax = 1.8 / 0.0254;
            c.headingFeedback.set(Controller.proportional(1.15));
            c.forwardTranslational.set(Controller.proportional(0.075));
            c.strafeTranslational.set(Controller.proportional(0.075));
            c.brake.set(Controller.proportionalFeedforward(1 / vmax));
            c.coast.set(Controller.proportionalFeedforward(1 / vmax));
            c.linearBrakeCoefficients.set(diagonal(0.09));
            c.quadraticBrakeCoefficients.set(diagonal(0.0021));
            c.headingBrakeCoefficients.set(Vector2D.cartesian(0.09, 0.025));
            c.maxAchievableForwardVelocity.set(vmax);
            c.maxAchievableStrafeVelocity.set(vmax);
            c.naturalForwardDeceleration.set(236.0);
            c.naturalStrafeDeceleration.set(236.0);
            c.maxPathSpeed.set(0.47);
            c.timeoutConstraint.set(650.0);
        });
        return new Follower(localizer(), new Wheels(fl, fr, rl, rr), new Foresight(config));
    }

    private static Matrix diagonal(double value) {
        return new Matrix(new double[][] {{value, 0}, {0, value}});
    }
    private record Wheels(DcMotorEx fl, DcMotorEx fr, DcMotorEx rl, DcMotorEx rr) implements Drivetrain {
        private double[] mix(DrivePowers p) {
            double f = p.forward(), l = p.strafe(), t = p.turn();
            return new double[] {f-l-t, f+l+t, f+l-t, f-l+t};
        }
        public void drive(DrivePowers powers, boolean manual) {
            double[] m = mix(powers);
            double scale = 1;
            for (double v : m) scale = Math.max(scale, Math.abs(v));
            fl.setPower(m[0] / scale);
            fr.setPower(m[1] / scale);
            rl.setPower(m[2] / scale);
            rr.setPower(m[3] / scale);
        }
        public double maxScaling(DrivePowers current, DrivePowers delta) {
            double[] m = mix(current), d = mix(delta);
            double k = 1;
            for (int i = 0; i < m.length; i++)
                if (d[i] != 0) k = Math.min(k, (Math.copySign(1, d[i]) - m[i]) / d[i]);
            return Math.max(0, k);
        }
        public void stop() { drive(DrivePowers.zero(), false); }
        public void stop(boolean brake) {
            for (var m : new DcMotorEx[] {fl, fr, rl, rr})
                m.setZeroPowerBehavior(brake ? DcMotorEx.ZeroPowerBehavior.BRAKE : DcMotorEx.ZeroPowerBehavior.FLOAT);
            stop();
        }
        public Map<String, Object> debug() { return Map.of(); }
        public double interpolateVelocity(double x, double y, double theta) {
            return 1 / Math.hypot(Math.cos(theta) / x, Math.sin(theta) / y);
        }
    }
}

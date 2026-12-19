package twin.link;

import com.qualcomm.robotcore.hardware.DcMotorEx;
import java.util.Objects;

final class Motor implements DcMotorEx {
    private Direction direction = Direction.FORWARD;
    private RunMode mode = RunMode.RUN_WITHOUT_ENCODER;
    private ZeroPowerBehavior zero;
    private double power, maxTicksPerSecond;
    int ticks;
    private int origin;
    double velocity;

    void configure(double limit, ZeroPowerBehavior policy) {
        maxTicksPerSecond = limit;
        zero = policy;
    }

    private void requireProject() {
        if (zero == null) throw new UnsupportedOperationException("Motor controls require Link v2");
    }

    public void setDirection(Direction direction) { this.direction = Objects.requireNonNull(direction); }
    public Direction getDirection() { return direction; }
    private int sign() { return direction == Direction.REVERSE ? -1 : 1; }

    public void setPower(double value) {
        if (!Double.isFinite(value)) throw new IllegalArgumentException("Non-finite motor power");
        power = mode == RunMode.STOP_AND_RESET_ENCODER ? 0 : Math.clamp(value, -1, 1);
    }

    public double getPower() { return power; }
    public int getCurrentPosition() { return (ticks - origin) * sign(); }
    public void setZeroPowerBehavior(ZeroPowerBehavior policy) {
        requireProject();
        zero = Objects.requireNonNull(policy);
    }
    public ZeroPowerBehavior getZeroPowerBehavior() { requireProject(); return zero; }

    public void setMode(RunMode mode) {
        requireProject();
        this.mode = Objects.requireNonNull(mode);
        if (mode == RunMode.STOP_AND_RESET_ENCODER) {
            power = 0;
            origin = ticks;
        }
    }

    public RunMode getMode() { requireProject(); return mode; }
    public void setVelocity(double ticksPerSecond) {
        setMode(RunMode.RUN_USING_ENCODER);
        setPower(ticksPerSecond / maxTicksPerSecond);
    }
    public double getVelocity() { requireProject(); return sign() * velocity; }

    double command() {
        // A small proportional correction around the model's free-speed feedforward.
        if (mode != RunMode.RUN_USING_ENCODER || power == 0) return power * sign();
        double error = power - getVelocity() / maxTicksPerSecond;
        return sign() * Math.clamp(power + 0.2 * error, -1, 1);
    }
}

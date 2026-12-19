package twin.link;

import com.qualcomm.robotcore.hardware.PwmControl;
import com.qualcomm.robotcore.hardware.Servo;
import java.util.Objects;

final class JointServo implements Servo, PwmControl {
    private Direction direction = Direction.FORWARD;
    private double min, max = 1;
    // This virtual servo spans 500..2500 us at full joint travel.
    private PwmRange range = new PwmRange(500, 2500);
    double target;

    JointServo(double target) { this.target = target; }
    public void setDirection(Direction d) { direction = Objects.requireNonNull(d); }
    public Direction getDirection() { return direction; }
    public PwmRange getPwmRange() { return range; }
    public void setPwmRange(PwmRange r) {
        Protocol.check(500 <= r.usPulseLower && r.usPulseLower < r.usPulseUpper && r.usPulseUpper <= 2500,
                "Servo supports 500..2500 us");
        range = r;
    }

    private double clip(double value) {
        Protocol.check(Double.isFinite(value), "Invalid servo position");
        return Math.clamp(value, 0, 1);
    }

    public void scaleRange(double low, double high) {
        Protocol.check(clip(low) < clip(high), "Invalid servo range");
        min = clip(low);
        max = clip(high);
    }

    public void setPosition(double value) {
        double u = direction == Direction.REVERSE ? 1 - clip(value) : clip(value);
        double pulse = range.usPulseLower + (min + u * (max - min)) * (range.usPulseUpper - range.usPulseLower);
        target = (pulse - 500) / 2000;
    }

    public double getPosition() {
        double scaled = (target * 2000 + 500 - range.usPulseLower) / (range.usPulseUpper - range.usPulseLower);
        double u = clip((scaled - min) / (max - min));
        return direction == Direction.REVERSE ? 1 - u : u;
    }
}

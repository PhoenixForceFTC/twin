package twin.link;

import com.qualcomm.robotcore.hardware.*;
import org.firstinspires.ftc.robotcore.external.navigation.*;

final class Devices {
    static final class Heading implements IMU {
        double yaw, rate, reference;
        public void resetYaw() { reference = yaw; }
        public YawPitchRollAngles getRobotYawPitchRollAngles() {
            return new YawPitchRollAngles(yaw - reference, SimClock.nanos());
        }
        public AngularVelocity getRobotAngularVelocity(AngleUnit unit) {
            return new AngularVelocity(unit, 0, 0, (float) unit.fromRadians(rate), SimClock.nanos());
        }
    }

    static final class Distance implements DistanceSensor {
        Double meters;
        public double getDistance(DistanceUnit unit) {
            return meters == null ? distanceOutOfRange : unit.fromMeters(meters);
        }
    }

    static final class Touch implements TouchSensor {
        boolean pressed;
        public boolean isPressed() { return pressed; }
        public double getValue() { return pressed ? 1 : 0; }
    }
}

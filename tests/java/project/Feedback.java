package probes;

import com.qualcomm.robotcore.eventloop.opmode.*;
import com.qualcomm.robotcore.hardware.*;
import org.firstinspires.ftc.robotcore.external.navigation.*;

@TeleOp
public class Feedback extends OpMode {
    private DcMotorEx fl, fr, rl, rr;
    private IMU imu;
    private TouchSensor bumper;
    private DistanceSensor range;

    public void init() {
        fl = hardwareMap.get(DcMotorEx.class, "frontLeft");
        fr = hardwareMap.get(DcMotorEx.class, "frontRight");
        rl = hardwareMap.get(DcMotorEx.class, "rearLeft");
        rr = hardwareMap.get(DcMotorEx.class, "rearRight");
        imu = hardwareMap.get(IMU.class, "imu");
        bumper = hardwareMap.get(TouchSensor.class, "touch");
        range = hardwareMap.get(DistanceSensor.class, "range");
        fl.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.FLOAT);
        fr.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
    }

    public void loop() {
        if (gamepad1.a) {
            imu.resetYaw();
            fl.setMode(DcMotor.RunMode.STOP_AND_RESET_ENCODER);
        }
        if (gamepad1.b) fl.setMode(DcMotor.RunMode.RUN_WITHOUT_ENCODER);
        double left = gamepad1.left_trigger, right = gamepad1.right_trigger;
        fl.setPower(left);
        rl.setPower(left);
        fr.setPower(right);
        rr.setPower(right);
        telemetry.addData("count", fl.getCurrentPosition());
        telemetry.addData("velocity", fl.getVelocity());
        telemetry.addData("deg", imu.getRobotYawPitchRollAngles().getYaw(AngleUnit.DEGREES));
        telemetry.addData("rad", imu.getRobotYawPitchRollAngles().getYaw(AngleUnit.RADIANS));
        telemetry.addData("rate", imu.getRobotAngularVelocity(AngleUnit.DEGREES).zRotationRate);
        telemetry.addData("touch", bumper.isPressed());
        telemetry.addData("range", range.getDistance(DistanceUnit.INCH));
        telemetry.update();
    }
}

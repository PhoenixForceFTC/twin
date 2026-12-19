package probes;

import com.qualcomm.robotcore.eventloop.opmode.*;
import com.qualcomm.robotcore.hardware.*;

@Autonomous
public class Stuck extends LinearOpMode {
    public void runOpMode() {
        DcMotor motor = hardwareMap.get(DcMotor.class, "frontLeft");
        Servo arm = hardwareMap.get(Servo.class, "arm");
        waitForStart();
        if (isStopRequested()) return;
        motor.setPower(1);
        arm.setPosition(1);
        idle();
        if (gamepad2.b) throw new IllegalStateException("Linear fault");
        while (true) Thread.onSpinWait();
    }
}

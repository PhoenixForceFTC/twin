package labs;

import com.qualcomm.robotcore.eventloop.opmode.*;
import com.qualcomm.robotcore.hardware.Servo;

@TeleOp(name = "E · Arm joint")
public final class Arm extends OpMode {
    private Servo arm;
    public void init() {
        arm = hardwareMap.get(Servo.class, "arm");
        arm.scaleRange(0.1, 0.9);
        arm.setDirection(Servo.Direction.REVERSE);
    }
    public void loop() {
        arm.setPosition(1 - gamepad2.right_trigger);
        telemetry.addData("Logical target", arm.getPosition());
    }
}

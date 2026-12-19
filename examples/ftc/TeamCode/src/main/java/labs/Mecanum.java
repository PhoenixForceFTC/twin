package labs;

import com.qualcomm.robotcore.eventloop.opmode.*;

@TeleOp(name = "A · Mecanum", group = "Labs")
public final class Mecanum extends OpMode {
    private Wheels drive;

    public void init() { drive = new Wheels(hardwareMap); }

    public void loop() {
        double f = -gamepad1.left_stick_y;
        double s = gamepad1.left_stick_x;
        double r = gamepad1.right_stick_x;
        double k = (gamepad2.a ? 0.3 : 1) / Math.max(1, Math.abs(f) + Math.abs(s) + Math.abs(r));
        drive.fl.setPower(k * (f + s + r));
        drive.fr.setPower(k * (f - s - r));
        drive.rl.setPower(k * (f - s + r));
        drive.rr.setPower(k * (f + s - r));
        telemetry.addData("Driver", gamepad1.getGamepadId());
        telemetry.addData("Operator", gamepad2.getGamepadId());
        telemetry.addData("Speed (ticks/s)", drive.fl.getVelocity());
    }

    public void stop() { drive.forward(0); }
}

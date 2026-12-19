package tests;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.OpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "Link safety probe")
public class Probe extends OpMode {
    private DcMotor drive;

    public void init() {
        drive = hardwareMap.get(DcMotor.class, "frontLeft");
        drive.setDirection(DcMotor.Direction.REVERSE);
        drive.setPower(5);
        System.out.print(ProcessHandle.current().pid());
    }

    public void loop() {
        if (gamepad1.left_stick_x > 0) throw new IllegalStateException("Probe fault");
        if (gamepad1.left_stick_x < 0) {
            while (true) Thread.onSpinWait();
        }
        if (gamepad1.right_stick_x > 0) System.exit(9);
        System.err.print("x".repeat(20000));
        telemetry.addData("count", drive.getCurrentPosition());
    }
}

package labs;

import com.qualcomm.robotcore.eventloop.opmode.*;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "C · Encoder threshold")
public final class Encoder extends LinearOpMode {
    public void runOpMode() {
        Wheels drive = new Wheels(hardwareMap);
        drive.fl.setMode(DcMotor.RunMode.STOP_AND_RESET_ENCODER);
        drive.fl.setMode(DcMotor.RunMode.RUN_USING_ENCODER);
        waitForStart();
        while (opModeIsActive() && drive.fl.getCurrentPosition() < 200) {
            drive.forward(0.5);
            drive.fl.setVelocity(800);
        }
        drive.forward(0);
        telemetry.addData("Encoder (ticks)", drive.fl.getCurrentPosition());
        telemetry.update();
    }
}

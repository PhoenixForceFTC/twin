package labs;

import com.qualcomm.robotcore.eventloop.opmode.*;
import com.qualcomm.robotcore.util.ElapsedTime;

@Autonomous(name = "B · Half second", group = "Labs")
public final class Timed extends LinearOpMode {
    @Override public void runOpMode() {
        Wheels drive = new Wheels(hardwareMap);
        ElapsedTime timer = new ElapsedTime();
        telemetry.addData("Waiting", !isStarted());
        waitForStart();
        try {
            if (isStopRequested()) return;
            telemetry.addData("At start (ms)", timer.milliseconds());
            timer.reset();
            drive.forward(0.5);
            sleep(500);
        } finally {
            drive.forward(0);
            telemetry.addData("Drive time (s)", timer.seconds());
            telemetry.addData("Cancelled", isStopRequested());
            telemetry.update();
        }
    }
}

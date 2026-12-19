package labs;

import com.qualcomm.robotcore.eventloop.opmode.*;
import com.qualcomm.robotcore.hardware.DistanceSensor;
import org.firstinspires.ftc.robotcore.external.navigation.DistanceUnit;

@Autonomous(name = "D · Approach cube")
public final class Obstacle extends LinearOpMode {
    public void runOpMode() {
        Wheels drive = new Wheels(hardwareMap);
        DistanceSensor range = hardwareMap.get(DistanceSensor.class, "range");
        waitForStart();
        while (opModeIsActive()) {
            double cm = range.getDistance(DistanceUnit.CM);
            if (cm == DistanceSensor.distanceOutOfRange || cm < 20) {
                telemetry.addData("Stop distance (cm)", cm);
                break;
            }
            drive.forward(0.3);
            idle();
        }
        drive.forward(0);
        telemetry.update();
    }
}

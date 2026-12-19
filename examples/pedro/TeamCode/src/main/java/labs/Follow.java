package labs;

import com.pedropathing.follower.Follower;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.Servo;
import twin.link.PedroBridge;

/** Cooperative execution. A guard exit is distinct from reaching Pedro's end constraints. */
final class Follow {
    static void run(LinearOpMode op, Follower follower, Servo intake, Servo feed) {
        var path = PedroBridge.plan();
        op.telemetry.addData("Pedro Core", "3.0.1");
        op.telemetry.addData("Localizer", PedroBridge.localization());
        op.waitForStart();
        if (op.isStopRequested()) return;
        follower.follow(path);
        int tick = 0, hold = 0;
        while (op.opModeIsActive()) {
            follower.update(1.0 / 120);
            if (!follower.following()) hold++;
            if (intake != null) intake.setPosition(tick < 90 ? 1 : 0);
            if (feed != null) feed.setPosition(hold >= 12 && hold < 76 ? 1 : 0);
            if (tick % 12 == 0) {
                op.telemetry.addData("Pedro mode", follower.mode().toString());
                op.telemetry.addData("Estimate X (in)", follower.pose().x());
                op.telemetry.addData("Estimate Y (in)", follower.pose().y());
            }
            if (hold >= (feed == null ? 36 : 180) || tick >= 960) break;
            tick++;
        }
        follower.stop();
        if (intake != null) intake.setPosition(0);
        if (feed != null) feed.setPosition(0);
        op.telemetry.addData("Exit", op.isStopRequested() ? "STOP" : tick >= 960 ? "8 s guard" : "Follower returned");
    }
}

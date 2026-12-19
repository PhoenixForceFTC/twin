package labs;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotorEx;
import twin.link.PedroBridge;

@Autonomous(name = "Pedro · Three segments", group = "Labs")
public final class PedroChain extends LinearOpMode {
    @Override public void runOpMode() {
        var follower = PedroBridge.follower(
                hardwareMap.get(DcMotorEx.class, "frontLeft"),
                hardwareMap.get(DcMotorEx.class, "frontRight"),
                hardwareMap.get(DcMotorEx.class, "rearLeft"),
                hardwareMap.get(DcMotorEx.class, "rearRight"));
        Follow.run(this, follower, null, null);
    }
}

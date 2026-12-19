package labs;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.OpMode;
import com.qualcomm.robotcore.hardware.DcMotorEx;
import com.qualcomm.robotcore.hardware.Servo;

/** TWIN demonstration only. Loop indices assume Link's 120 Hz simulation clock. */
@Autonomous(name = "Relay · Garden trial", group = "Labs")
public final class RelayAuto extends OpMode {
    private DcMotorEx fl, fr, rl, rr;
    private Servo collector, feeder;
    private int tick;

    @Override public void init() {
        fl = hardwareMap.get(DcMotorEx.class, "frontLeft");
        fr = hardwareMap.get(DcMotorEx.class, "frontRight");
        rl = hardwareMap.get(DcMotorEx.class, "rearLeft");
        rr = hardwareMap.get(DcMotorEx.class, "rearRight");
        collector = hardwareMap.get(Servo.class, "collector");
        feeder = hardwareMap.get(Servo.class, "feeder");
        tick = 0;
    }

    private void drive(double power) {
        fl.setPower(power);
        fr.setPower(power);
        rl.setPower(power);
        rr.setPower(power);
    }

    @Override public void loop() {
        drive(tick < 44 ? 0.29 : (tick >= 100 && tick < 173 ? 0.5 : 0));
        collector.setPosition(tick < 90 ? 1 : 0);
        feeder.setPosition(tick >= 230 && tick < 290 ? 1 : 0);
        if (tick % 12 == 0) telemetry.addData("Trial tick", tick);
        tick++;
    }

    @Override public void stop() {
        drive(0);
        collector.setPosition(0);
        feeder.setPosition(0);
    }
}

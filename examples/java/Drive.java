package examples;

import com.qualcomm.robotcore.eventloop.opmode.OpMode;
import com.qualcomm.robotcore.eventloop.opmode.TeleOp;
import com.qualcomm.robotcore.hardware.DcMotor;

@TeleOp(name = "TWIN four-wheel drive", group = "10100 Labs")
public final class Drive extends OpMode {
    private DcMotor fl, fr, rl, rr;

    @Override public void init() {
        fl = hardwareMap.get(DcMotor.class, "frontLeft");
        fr = hardwareMap.get(DcMotor.class, "frontRight");
        rl = hardwareMap.get(DcMotor.class, "rearLeft");
        rr = hardwareMap.get(DcMotor.class, "rearRight");
        telemetry.addData("Drive", "Four motors ready");
    }

    @Override public void init_loop() {
        telemetry.addData("Ready", fl.getCurrentPosition());
    }

    @Override public void start() {
        System.out.println("Drive started");
    }

    @Override public void loop() {
        double forward = -gamepad1.left_stick_y;
        double right = gamepad1.left_stick_x;
        double turn = gamepad1.right_stick_x;
        double scale = Math.max(1, Math.abs(forward) + Math.abs(right) + Math.abs(turn));
        fl.setPower((forward + right + turn) / scale);
        fr.setPower((forward - right - turn) / scale);
        rl.setPower((forward - right + turn) / scale);
        rr.setPower((forward + right - turn) / scale);
        telemetry.addData("Time (s)", "%.3f", time);
        telemetry.addData("Encoders (ticks)", "%d %d %d %d", fl.getCurrentPosition(),
                fr.getCurrentPosition(), rl.getCurrentPosition(), rr.getCurrentPosition());
    }

    @Override public void stop() {
        for (DcMotor motor : new DcMotor[] { fl, fr, rl, rr }) motor.setPower(0);
        System.out.println("Drive stopped");
    }
}

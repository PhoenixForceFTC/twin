package labs;

import com.qualcomm.robotcore.hardware.DcMotorEx;
import com.qualcomm.robotcore.hardware.HardwareMap;

final class Wheels {
    final DcMotorEx fl, fr, rl, rr;

    Wheels(HardwareMap map) {
        fl = map.get(DcMotorEx.class, "frontLeft");
        fr = map.get(DcMotorEx.class, "frontRight");
        rl = map.get(DcMotorEx.class, "rearLeft");
        rr = map.get(DcMotorEx.class, "rearRight");
    }

    void forward(double power) {
        fl.setPower(power);
        fr.setPower(power);
        rl.setPower(power);
        rr.setPower(power);
    }
}

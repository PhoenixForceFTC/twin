package twin.link;

import java.util.Locale;
import org.firstinspires.ftc.robotcore.external.Telemetry;

final class Display implements Telemetry {
    private final StringBuilder pending = new StringBuilder();
    private final StringBuilder fields = new StringBuilder();
    private int count;
    private final StringBuilder sent = new StringBuilder();

    public Item addData(String caption, Object value) {
        String text = String.valueOf(value);
        String line = caption + " = " + text + "\n";
        if (line.length() + pending.length() + sent.length() > 1024) {
            throw new IllegalArgumentException("Telemetry exceeds 1024 characters per callback");
        }
        pending.append(line);
        fields.append(" ").append(Protocol.encode(caption)).append(" ").append(Protocol.encode(text));
        count++;
        return () -> caption;
    }

    public Item addData(String caption, String format, Object... args) {
        return addData(caption, String.format(Locale.ROOT, format, args));
    }

    public boolean update() {
        if (pending.isEmpty()) return false;
        sent.append(pending);
        pending.setLength(0);
        return true;
    }

    String packet() {
        String result = count + fields.toString();
        collect();
        return result;
    }

    String collect() {
        update();
        String text = sent.toString();
        sent.setLength(0);
        fields.setLength(0);
        count = 0;
        return text;
    }
}

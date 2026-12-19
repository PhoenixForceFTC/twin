package twin.link;

/** A fresh JVM owns one clock. Only a snapshot may move it. */
public final class SimClock {
    static volatile int tick;
    public static long nanos() { return Math.round(tick * (1e9 / 120)); }
    private SimClock() {}
}

package com.qualcomm.hardware.lynx;

/** Enumeration type for projects that iterate over attached hubs. TWIN has zero hubs. */
public abstract class LynxModule {
    public enum BulkCachingMode { MANUAL }
    public abstract void setBulkCachingMode(BulkCachingMode mode);
    public abstract void clearBulkCache();
}

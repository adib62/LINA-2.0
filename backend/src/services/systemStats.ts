import * as os from "os";

export interface SystemStats {
    /** Pemakaian CPU semua core, 0-100. */
    cpu: number;
    /** Pemakaian RAM, 0-100. */
    memory: number;
    memoryUsedGB: number;
    memoryTotalGB: number;
}

const SAMPLE_MS = 300;
const GB = 1024 ** 3;

function cpuTimes(): { idle: number; total: number } {
    let idle = 0;
    let total = 0;
    for (const { times } of os.cpus()) {
        idle += times.idle;
        total += times.user + times.nice + times.sys + times.idle + times.irq;
    }
    return { idle, total };
}

/** CPU dihitung dari selisih dua sampel, karena os.cpus() isinya waktu kumulatif sejak boot. */
export async function getSystemStats(): Promise<SystemStats> {
    const before = cpuTimes();
    await new Promise(resolve => setTimeout(resolve, SAMPLE_MS));
    const after = cpuTimes();

    const total = after.total - before.total;
    const cpu = total > 0 ? (1 - (after.idle - before.idle) / total) * 100 : 0;

    const memTotal = os.totalmem();
    const memUsed = memTotal - os.freemem();

    return {
        cpu: Math.min(100, Math.max(0, cpu)),
        memory: (memUsed / memTotal) * 100,
        memoryUsedGB: memUsed / GB,
        memoryTotalGB: memTotal / GB
    };
}

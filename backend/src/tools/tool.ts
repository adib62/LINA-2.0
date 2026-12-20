export interface ToolResult {
    success: boolean;
    message?: string;
    data?: unknown;
    /** Kalau diisi, dikirim apa adanya ke pengguna tanpa disusun ulang LLM (biar gak dikarang). */
    jawaban?: string;
}

export interface Tool {

    name: string;

    description: string;

    parameters: Record<string, unknown>;

    execute(args: Record<string, unknown>): Promise<ToolResult>;

}
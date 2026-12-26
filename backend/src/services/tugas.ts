import { JsonStore, makeId } from "./store";

export type TahapTugas = "h-3" | "h-1" | "3-jam";

export interface Tugas {
    id: string;
    nama: string;
    matkul: string;
    /** Epoch ms. */
    deadline: number;
    createdAt: number;
    done: boolean;
    /** Tahap yang udah disampaikan, atau udah kelewat waktu tugasnya dicatat. */
    diingatkan: TahapTugas[];
}

const store = new JsonStore<Tugas>("tugas.json");

/** Pengingat harian jatuh jam 9 pagi: deadline 23.59 jangan bikin LINA ngingetin tengah malam. */
const JAM_HARIAN = 9;

/** Jam 9 pagi, `hari` hari sebelum tanggal deadline. */
function pagiSebelum(deadline: number, hari: number): number {
    const d = new Date(deadline);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - hari, JAM_HARIAN).getTime();
}

export function jadwalIngat(deadline: number): { tahap: TahapTugas; at: number }[] {
    return [
        { tahap: "h-3", at: pagiSebelum(deadline, 3) },
        { tahap: "h-1", at: pagiSebelum(deadline, 1) },
        { tahap: "3-jam", at: deadline - 3 * 3_600_000 }
    ];
}

const tahapLewat = (deadline: number, now: number): TahapTugas[] =>
    jadwalIngat(deadline).filter(j => j.at <= now).map(j => j.tahap);

export function listTugas(termasukSelesai = false): Tugas[] {
    return store.all()
        .filter(t => termasukSelesai || !t.done)
        .sort((a, b) => a.deadline - b.deadline);
}

export function buatTugas(nama: string, matkul: string, deadline: number, now = Date.now()): Tugas {
    return store.add({
        id: makeId("tg"),
        nama: nama.trim(),
        matkul: matkul.trim(),
        deadline,
        createdAt: now,
        done: false,
        diingatkan: tahapLewat(deadline, now)
    });
}

/** Deadline mundur atau maju: jadwal pengingatnya dihitung ulang. */
export function ubahDeadline(id: string, deadline: number, now = Date.now()): Tugas | undefined {
    return store.update(id, { deadline, diingatkan: tahapLewat(deadline, now) });
}

export const selesaikanTugas = (id: string): Tugas | undefined => store.update(id, { done: true });

export const hapusTugas = (id: string): boolean => store.remove(id);

/** Tugas aktif yang memuat semua kata pencarian. Bisa lebih dari satu, biar pemanggil nanya yang mana. */
export function cariTugas(query: string): Tugas[] {
    const kata = query.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(k => k && k !== "tugas");
    if (kata.length === 0) return [];
    return listTugas().filter(t => {
        const isi = `${t.nama} ${t.matkul}`.toLowerCase();
        return kata.every(k => isi.includes(k));
    });
}

/** Pesannya nyinggung tugas aktif: kata "tugas", atau kata (4 huruf ke atas) dari nama/matkulnya. */
export function nyinggungTugas(pesan: string): boolean {
    const aktif = listTugas();
    if (aktif.length === 0) return false;
    const kata = new Set(pesan.toLowerCase().split(/[^\p{L}\p{N}]+/u));
    return kata.has("tugas") || kata.has("tugasnya") || aktif.some(t =>
        `${t.nama} ${t.matkul}`.toLowerCase().split(/[^\p{L}\p{N}]+/u).some(k => k.length >= 4 && kata.has(k)));
}

/** Tugas yang punya tahap pengingat sudah tiba tapi belum disampaikan. */
export function tugasPerluDiingatkan(now = Date.now()): Tugas[] {
    return listTugas().filter(t => tahapLewat(t.deadline, now).some(x => !t.diingatkan.includes(x)));
}

/** Semua tahap yang sudah tiba ditandai sekaligus: laptop baru nyala gak bikin LINA ngulang tiga kali. */
export function tandaiDiingatkan(id: string, now = Date.now()): void {
    const t = store.find(id);
    if (t) store.update(id, { diingatkan: tahapLewat(t.deadline, now) });
}

export const namaTugas = (t: Tugas): string => t.matkul ? `${t.nama} (${t.matkul})` : t.nama;

import { downloadAdminTimelinePdf } from "../pdfAdminTimeline.js";
import { downloadPdf } from "../pdfReport.js";
import { getProfileForSession } from "../profiles.js";

/** Supabase oturum kaydı → katılımcı raporu PDF argümanları. */
export function sessionToParticipantReportArgs(session, pressTimeline = []) {
  if (!session?.logs?.length) {
    throw new Error("Bu test için deneme kaydı (logs) bulunamadı.");
  }
  if (!session?.target) {
    throw new Error("Bu test için hedef nesne kaydı bulunamadı.");
  }
  const profile = getProfileForSession(session);
  return {
    participant: {
      name: session.participant_name ?? "Katılımcı",
      age: session.participant_age ?? null,
      birthDate: session.participant_birth_date ?? null,
      gender: session.participant_gender ?? null
    },
    profile,
    logs: session.logs,
    target: session.target,
    pressTimeline: pressTimeline ?? []
  };
}

/** Katılımcı test raporu — PDF indir (veritabanından yeniden üretir). Varsayılan V4. */
export async function downloadParticipantReportFromSession(session, pressTimeline = [], locale = "tr") {
  await downloadPdf({ ...sessionToParticipantReportArgs(session, pressTimeline), locale });
}

/**
 * V5 deneysel katılımcı raporu — yalnızca admin indirme.
 * Storage / e-posta / kayıtlı skor güncellenmez.
 */
export async function downloadParticipantReportV5FromSession(session, pressTimeline = [], locale = "tr") {
  await downloadPdf({
    ...sessionToParticipantReportArgs(session, pressTimeline),
    locale,
    scoringVersion: "v5"
  });
}

/** Admin — belirli puanlama sürümüyle PDF (karşılaştırma). Storage/e-posta güncellenmez. */
export async function downloadParticipantReportVersionFromSession(session, pressTimeline = [], locale = "tr", version = "v4") {
  await downloadPdf({
    ...sessionToParticipantReportArgs(session, pressTimeline),
    locale,
    scoringVersion: version
  });
}

/** Admin — V6 PDF (V5 + yaş/tempo geç eşiği). Storage/e-posta güncellenmez. */
export async function downloadParticipantReportV6FromSession(session, pressTimeline = [], locale = "tr") {
  await downloadPdf({
    ...sessionToParticipantReportArgs(session, pressTimeline),
    locale,
    scoringVersion: "v6"
  });
}

/** Admin basış raporu — PDF indir. */
export async function downloadPressReportFromSession(session, timeline) {
  if (!timeline?.length) {
    throw new Error("Bu test için basış kaydı yok (eski kayıt veya timeline boş).");
  }
  await downloadAdminTimelinePdf({
    session,
    timeline,
    target: session.target
  });
}

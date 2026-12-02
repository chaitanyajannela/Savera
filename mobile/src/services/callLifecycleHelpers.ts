import { saveraCallController } from "@/services/callController";
import type { CallDetail } from "@/types/api";

export const callTranslationStateSync = {
  acceptAndEnter: async (
    call: CallDetail,
    currentUserId: string,
    accessToken: string
  ): Promise<void> => {
    await saveraCallController.initializeActiveSession(call, currentUserId, accessToken);
  },
};

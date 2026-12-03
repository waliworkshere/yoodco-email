-- CreateTable
CREATE TABLE "TestSend" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "mailboxId" TEXT,
    "fromEmail" TEXT NOT NULL,
    "toEmail" TEXT NOT NULL,
    "writtenFor" TEXT NOT NULL,
    "step" INTEGER NOT NULL,
    "subject" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "sentById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TestSend_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TestSend_campaignId_createdAt_idx" ON "TestSend"("campaignId", "createdAt");

-- CreateIndex
CREATE INDEX "TestSend_mailboxId_createdAt_idx" ON "TestSend"("mailboxId", "createdAt");

-- AddForeignKey
ALTER TABLE "TestSend" ADD CONSTRAINT "TestSend_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestSend" ADD CONSTRAINT "TestSend_mailboxId_fkey" FOREIGN KEY ("mailboxId") REFERENCES "Mailbox"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Backfill: the test emails sent on 3 Dec 2026 before test sends were recorded
-- (only applies in the workspace that has this campaign)
INSERT INTO "TestSend" ("id", "campaignId", "mailboxId", "fromEmail", "toEmail", "writtenFor", "step", "subject", "status", "createdAt")
SELECT v.id, c."id", (SELECT m."id" FROM "Mailbox" m WHERE m."email" = 'pauline@ownerrecon.com' LIMIT 1),
       'pauline@ownerrecon.com', v.to_email, 'markk@gssonline.com', v.step, v.subject, 'SENT', v.created_at::timestamp
FROM "Campaign" c
CROSS JOIN (VALUES
  ('bf_ts_p1', 'peauger.pauline@gmail.com', 1, '[Test 1/3 → markk@gssonline.com] How much could Ground Support Specialist L.L.C borrow?', '2026-12-03 17:54:00'),
  ('bf_ts_p2', 'peauger.pauline@gmail.com', 2, '[Test 2/3 → markk@gssonline.com] Which bank fits your next investment?', '2026-12-03 17:54:01'),
  ('bf_ts_p3', 'peauger.pauline@gmail.com', 3, '[Test 3/3 → markk@gssonline.com] Before you commit to your next investment', '2026-12-03 17:54:02'),
  ('bf_ts_l1', 'lionel.benizri@gmail.com', 1, '[Test 1/3 → markk@gssonline.com] How much could Ground Support Specialist L.L.C borrow?', '2026-12-03 18:17:00'),
  ('bf_ts_l2', 'lionel.benizri@gmail.com', 2, '[Test 2/3 → markk@gssonline.com] Which bank fits your next investment?', '2026-12-03 18:17:01'),
  ('bf_ts_l3', 'lionel.benizri@gmail.com', 3, '[Test 3/3 → markk@gssonline.com] Before you commit to your next investment', '2026-12-03 18:17:02')
) AS v(id, to_email, step, subject, created_at)
WHERE c."id" = 'cmx6ps6pw00dsjq07roqyow57';

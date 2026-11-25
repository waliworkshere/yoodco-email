-- CreateEnum
CREATE TYPE "WaBroadcastStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'SENDING', 'COMPLETED', 'FAILED', 'CANCELED');

-- CreateEnum
CREATE TYPE "WaRecipientStatus" AS ENUM ('PENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED');

-- AlterTable
ALTER TABLE "Meeting" ADD COLUMN     "phone" TEXT,
ADD COLUMN     "reminderSentAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "WaAccount" (
    "id" TEXT NOT NULL,
    "wabaId" TEXT NOT NULL,
    "phoneNumberId" TEXT NOT NULL,
    "displayPhone" TEXT,
    "verifiedName" TEXT,
    "accessTokenEnc" TEXT NOT NULL,
    "appId" TEXT,
    "appSecretEnc" TEXT,
    "sandbox" BOOLEAN NOT NULL DEFAULT false,
    "sandboxTemplates" JSONB NOT NULL DEFAULT '[]',
    "reminderTemplate" TEXT,
    "reminderLanguage" TEXT,
    "reminderHours" INTEGER NOT NULL DEFAULT 24,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WaAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaContact" (
    "id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "name" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "optedIn" BOOLEAN NOT NULL DEFAULT true,
    "contactId" TEXT,
    "lastInboundAt" TIMESTAMP(3),
    "lastMessageAt" TIMESTAMP(3),
    "lastMessagePreview" TEXT,
    "unread" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WaContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaBroadcast" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "templateName" TEXT NOT NULL,
    "templateLanguage" TEXT NOT NULL,
    "templateComponents" JSONB NOT NULL DEFAULT '[]',
    "variableMap" JSONB NOT NULL DEFAULT '[]',
    "headerMediaId" TEXT,
    "headerType" TEXT,
    "audienceTags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "WaBroadcastStatus" NOT NULL DEFAULT 'DRAFT',
    "scheduledAt" TIMESTAMP(3),
    "total" INTEGER NOT NULL DEFAULT 0,
    "sent" INTEGER NOT NULL DEFAULT 0,
    "delivered" INTEGER NOT NULL DEFAULT 0,
    "read" INTEGER NOT NULL DEFAULT 0,
    "replied" INTEGER NOT NULL DEFAULT 0,
    "failed" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WaBroadcast_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaBroadcastRecipient" (
    "id" TEXT NOT NULL,
    "broadcastId" TEXT NOT NULL,
    "waContactId" TEXT,
    "phone" TEXT NOT NULL,
    "name" TEXT,
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "status" "WaRecipientStatus" NOT NULL DEFAULT 'PENDING',
    "waMessageId" TEXT,
    "error" TEXT,
    "repliedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WaBroadcastRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaMessage" (
    "id" TEXT NOT NULL,
    "waContactId" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'text',
    "body" TEXT,
    "payload" JSONB,
    "waMessageId" TEXT,
    "status" TEXT,
    "source" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WaMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaFlow" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "matchType" TEXT NOT NULL DEFAULT 'exact',
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "nodes" JSONB NOT NULL DEFAULT '[]',
    "edges" JSONB NOT NULL DEFAULT '[]',
    "runs" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WaFlow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaFlowSession" (
    "waContactId" TEXT NOT NULL,
    "flowId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WaFlowSession_pkey" PRIMARY KEY ("waContactId")
);

-- CreateTable
CREATE TABLE "WaSeries" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tag" TEXT NOT NULL,
    "intervalDays" INTEGER NOT NULL DEFAULT 7,
    "sendHour" INTEGER NOT NULL DEFAULT 9,
    "steps" JSONB NOT NULL DEFAULT '[]',
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WaSeries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaSeriesMember" (
    "id" TEXT NOT NULL,
    "seriesId" TEXT NOT NULL,
    "waContactId" TEXT NOT NULL,
    "nextStep" INTEGER NOT NULL DEFAULT 0,
    "nextAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WaSeriesMember_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WaAccount_phoneNumberId_key" ON "WaAccount"("phoneNumberId");

-- CreateIndex
CREATE UNIQUE INDEX "WaContact_phone_key" ON "WaContact"("phone");

-- CreateIndex
CREATE INDEX "WaContact_lastMessageAt_idx" ON "WaContact"("lastMessageAt");

-- CreateIndex
CREATE INDEX "WaBroadcastRecipient_broadcastId_status_idx" ON "WaBroadcastRecipient"("broadcastId", "status");

-- CreateIndex
CREATE INDEX "WaBroadcastRecipient_waMessageId_idx" ON "WaBroadcastRecipient"("waMessageId");

-- CreateIndex
CREATE INDEX "WaMessage_waContactId_createdAt_idx" ON "WaMessage"("waContactId", "createdAt");

-- CreateIndex
CREATE INDEX "WaMessage_waMessageId_idx" ON "WaMessage"("waMessageId");

-- CreateIndex
CREATE INDEX "WaSeriesMember_nextAt_idx" ON "WaSeriesMember"("nextAt");

-- CreateIndex
CREATE UNIQUE INDEX "WaSeriesMember_seriesId_waContactId_key" ON "WaSeriesMember"("seriesId", "waContactId");

-- AddForeignKey
ALTER TABLE "WaBroadcastRecipient" ADD CONSTRAINT "WaBroadcastRecipient_broadcastId_fkey" FOREIGN KEY ("broadcastId") REFERENCES "WaBroadcast"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaBroadcastRecipient" ADD CONSTRAINT "WaBroadcastRecipient_waContactId_fkey" FOREIGN KEY ("waContactId") REFERENCES "WaContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaMessage" ADD CONSTRAINT "WaMessage_waContactId_fkey" FOREIGN KEY ("waContactId") REFERENCES "WaContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaFlowSession" ADD CONSTRAINT "WaFlowSession_waContactId_fkey" FOREIGN KEY ("waContactId") REFERENCES "WaContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaFlowSession" ADD CONSTRAINT "WaFlowSession_flowId_fkey" FOREIGN KEY ("flowId") REFERENCES "WaFlow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaSeriesMember" ADD CONSTRAINT "WaSeriesMember_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "WaSeries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaSeriesMember" ADD CONSTRAINT "WaSeriesMember_waContactId_fkey" FOREIGN KEY ("waContactId") REFERENCES "WaContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

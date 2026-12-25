import { syntheticBusinessDataset } from "@/test/seed-records";
import { InMemoryExtractionRepository, InMemoryInvestigationRepository, InMemorySignalRepository, MemoryDb } from "./memory";
import { describeExtractionContract } from "./extraction-contract";
import { InMemoryBusinessRecordReader } from "./memory-records";
import { describeSignalRepositoryContract, makeStored, TENANT_A } from "./contract";
import { describeInvestigationContract } from "./investigation-contract";
import { describeCatalogContract } from "./catalog-contract";
import { describeGovernanceContract } from "./governance-contract";
import { InMemoryGovernanceRepository } from "./memory-governance";
import { describeIntegrationContract } from "./integration-contract";
import { InMemoryIntegrationRepository } from "./memory-integrations";
import { makeCase } from "./investigation-contract";
import { describeConnectionContract } from "./connection-contract";
import { describeAssistantContract } from "./assistant-contract";
import { InMemoryAssistantRepository } from "./memory-assistant";
import { describeInformationContract } from "./information-contract";
import { InMemoryInformationRequestRepository } from "./memory-information";
import { InMemoryConnectionRepository } from "./memory-connections";
import { describeOrganizationContract } from "./organization-contract";
import { InMemoryOrganizationRepository } from "./memory-organizations";

describeOrganizationContract("in-memory", async () => ({ orgs: new InMemoryOrganizationRepository(new MemoryDb()) }));

const owner = (tenantId: string) => ({
  tenantId, id: "USR-OWNER", email: `owner@${tenantId}.test`, displayName: "Owner", role: "manager" as const,
  passwordHash: null, googleSub: `sub-${tenantId}`, disabledAt: null, createdAt: "2026-10-24T08:00:00.000Z", dataMode: "live" as const,
});

describeSignalRepositoryContract("in-memory", async () => ({ repo: new InMemorySignalRepository() }));

describeInvestigationContract("in-memory", async () => {
  const db = new MemoryDb();
  const reader = new InMemoryBusinessRecordReader();
  const seededAt = new Date("2026-10-24T06:00:00.000Z");
  reader.load(TENANT_A, syntheticBusinessDataset(seededAt), seededAt.toISOString());
  return { signals: new InMemorySignalRepository(db), investigations: new InMemoryInvestigationRepository(db), reader };
});

describeExtractionContract("in-memory", async () => {
  const db = new MemoryDb();
  return { signals: new InMemorySignalRepository(db), extractions: new InMemoryExtractionRepository(db) };
});

describeCatalogContract("in-memory", async () => {
  const catalog = new InMemoryBusinessRecordReader();
  return {
    catalog,
    seed: (tenantId) => catalog.load(tenantId, syntheticBusinessDataset(new Date("2026-10-24T06:00:00.000Z")), "2026-10-24T06:00:00.000Z"),
  };
});

describeGovernanceContract("in-memory", async () => {
  const db = new MemoryDb();
  const signals = new InMemorySignalRepository(db);
  const investigations = new InMemoryInvestigationRepository(db);
  return {
    governance: new InMemoryGovernanceRepository(db),
    ensureTenant: (id) => signals.ensureTenant(id, id),
    seedCase: (tenantId, caseId) => investigations.transaction((tx) => tx.insertCase(makeCase(caseId, tenantId))),
  };
});

describeIntegrationContract("in-memory", async () => {
  const db = new MemoryDb();
  const signals = new InMemorySignalRepository(db);
  return {
    integrations: new InMemoryIntegrationRepository(db),
    ensureTenant: (id) => signals.ensureTenant(id, id),
  };
});

describeConnectionContract("in-memory", async () => {
  const db = new MemoryDb();
  const signals = new InMemorySignalRepository(db);
  const governance = new InMemoryGovernanceRepository(db);
  return {
    connections: new InMemoryConnectionRepository(db),
    ensureTenantWithUser: async (id) => {
      await signals.ensureTenant(id, id);
      await governance.upsertUser(owner(id));
    },
  };
});

describeInformationContract("in-memory", async () => {
  const db = new MemoryDb();
  const signals = new InMemorySignalRepository(db);
  const investigations = new InMemoryInvestigationRepository(db);
  const governance = new InMemoryGovernanceRepository(db);
  return {
    requests: new InMemoryInformationRequestRepository(db),
    seed: async (id, signalId) => {
      await signals.ensureTenant(id, id);
      await governance.upsertUser(owner(id));
      await signals.transaction((tx) => tx.insertSignal(makeStored(signalId, id)));
      await investigations.transaction((tx) => tx.insertCase(makeCase("INV-1", id)));
    },
  };
});

describeAssistantContract("in-memory", async () => {
  const db = new MemoryDb();
  const signals = new InMemorySignalRepository(db);
  const governance = new InMemoryGovernanceRepository(db);
  return {
    assistant: new InMemoryAssistantRepository(db),
    ensureTenantWithUser: async (id) => {
      await signals.ensureTenant(id, id);
      await governance.upsertUser(owner(id));
    },
  };
});

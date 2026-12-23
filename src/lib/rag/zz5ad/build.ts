import { createTestDatabase, loadFixtureCorpus } from "./probe";
const db = await createTestDatabase("p5adbig"); await loadFixtureCorpus(db.sql); console.log(db.url.split("/").pop()); process.exit(0);

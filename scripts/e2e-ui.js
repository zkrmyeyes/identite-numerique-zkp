const { chromium } = require("playwright");
// Scénario de démo complet piloté dans un vrai navigateur (Playwright).
// Prérequis : nœud + déploiement frais, et le frontend servi (npm run frontend:dev -> 5173, ou vite preview -> 4173).
// Usage : npm i -D playwright && npx playwright install chromium && node scripts/e2e-ui.js [url]
const URL = process.argv[2] || "http://127.0.0.1:5173/";
const log = (...a) => console.log(...a);

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  const tab = (name) => page.getByRole("button", { name }).first().click();
  const text = async (s, t = 60000) => page.getByText(s).first().waitFor({ timeout: t });
  const shot = (n) => page.screenshot({ path: `./${n}.png` });

  await page.goto(URL);
  await text("chaîne connectée");
  log("1. app chargée, chaîne connectée");

  // Portefeuille : créer identité
  await tab("2 · Portefeuille");
  await page.getByRole("button", { name: "Créer mon identité" }).click();
  await text("Identité enregistrée sur la chaîne");
  log("2. identité créée (DID on-chain)");

  // Émetteur : délivrer
  await tab("1 · Émetteur");
  await text("Émetteur approuvé");
  await page.getByRole("button", { name: "Délivrer", exact: true }).click();
  await text("Attestation enregistrée sur la chaîne");
  log("3. attestation délivrée");

  // Portefeuille : récupérer
  await tab("2 · Portefeuille");
  await page.getByRole("button", { name: "Récupérer les nouvelles attestations" }).click();
  await text("1 attestation(s) vérifiée(s)");
  log("4. attestation reçue et vérifiée (signature + engagement + registre)");

  // Vérificateur : poser la question
  await tab("3 · Vérificateur");
  await page.getByRole("button", { name: "Demander une preuve" }).click();
  await text("Question publiée");
  log("5. question posée");

  // Portefeuille : prouver
  await tab("2 · Portefeuille");
  await page.getByRole("button", { name: /Prouver : J'ai 18 ans/ }).click();
  await text("Preuve générée dans votre navigateur");
  const t = await page.getByText(/Preuve générée dans votre navigateur en/).first().textContent();
  log("6. " + t.slice(0, 90));
  await shot("wallet-proof");
  await page.getByRole("button", { name: "Envoyer au site vérificateur" }).click();

  // Vérificateur : vérifier
  await tab("3 · Vérificateur");
  await page.getByRole("button", { name: "Vérifier la preuve" }).click();
  await text("Accès accordé");
  log("7. ✔ Accès accordé (vérification on-chain)");
  await shot("verifier-ok");
  await page.getByRole("button", { name: /rejouer cette preuve/ }).click();
  await text("Rejeu refusé");
  log("8. rejeu refusé : " + (await page.getByText(/Rejeu refusé/).first().textContent()));

  // Révocation
  await tab("1 · Émetteur");
  await page.getByRole("button", { name: "Révoquer" }).first().click();
  await text("Attestation révoquée");
  log("9. attestation révoquée");
  await tab("3 · Vérificateur");
  await page.getByRole("button", { name: "Demander une preuve" }).click();
  await tab("2 · Portefeuille");
  await text("Révoquée");
  await page.getByRole("button", { name: /Prouver : J'ai 18 ans/ }).click();
  await text("Preuve générée dans votre navigateur");
  await page.getByRole("button", { name: "Envoyer au site vérificateur" }).click();
  await tab("3 · Vérificateur");
  await page.getByRole("button", { name: "Vérifier la preuve" }).click();
  await text("Attestation inexistante, révoquée");
  log("10. ✘ preuve avec attestation révoquée refusée");
  await shot("verifier-revoked");

  // Mineur
  await tab("1 · Émetteur");
  await page.locator('input[type="date"]').fill("2015-01-01");
  await page.getByRole("button", { name: "Délivrer", exact: true }).click();
  await text("Attestation enregistrée");
  await tab("3 · Vérificateur");
  await page.getByRole("button", { name: "Demander une preuve" }).click();
  await tab("2 · Portefeuille");
  await page.getByRole("button", { name: "Récupérer les nouvelles attestations" }).click();
  await text("1 attestation(s) vérifiée(s)");
  // sélectionner l'attestation du mineur (la dernière valide)
  const selects = page.locator("select");
  const n = await selects.count();
  const credSelect = selects.nth(n - 1);
  const opts = await credSelect.locator("option").count();
  await credSelect.selectOption({ index: opts - 1 });
  await credSelect.selectOption(String(opts - 1)); // dernière attestation = celle du mineur
  await page.getByRole("button", { name: /Prouver : J'ai 18 ans/ }).click();
  await text("Preuve impossible");
  log("11. mineur : preuve impossible");
  await shot("wallet-minor");

  console.log("ERREURS NAVIGATEUR:", errors.length ? errors.slice(0, 5) : "aucune");
  await browser.close();
})().catch(async (e) => { console.error("ECHEC:", e.message.split("\n")[0]); process.exit(1); });

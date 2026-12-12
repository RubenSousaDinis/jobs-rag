import { describe, expect, it } from "vitest";
import { detectLang } from "./lang";

describe("detectLang", () => {
  it.each<[string, string | null]>([
    ["We are looking for an engineer who will join our team and help us build the tools that you use.", "en"],
    ["Wir suchen eine Person, die mit uns arbeitet und die Zukunft der Firma gestaltet. Du bist nicht allein, das ist sicher.", "de"],
    ["Nous cherchons une personne pour rejoindre notre équipe. Vous travaillerez avec les équipes et des clients dans le monde.", "fr"],
    ["Buscamos una persona para el equipo de producto. Trabajarás con los clientes y las personas que usan nuestro servicio.", "es"],
    ["Procuramos uma pessoa para a nossa equipa. Você vai trabalhar com os clientes e não precisa de experiência em vendas.", "pt"],
    ["Cerchiamo una persona per il nostro team. Lavorerai con gli utenti e con le persone che sono nel gruppo della società.", "it"],
    ["Wij zoeken een collega voor het team. Je werkt met ons aan de producten van een bedrijf en bent niet alleen bij ons.", "nl"],
    ["Senior Backend Engineer", null],
    ["", null],
  ])("%s → %s", (text, expected) => {
    expect(detectLang(text)).toBe(expected);
  });

  it("returns null for null", () => {
    expect(detectLang(null)).toBeNull();
  });
});

class SiftFilter {
  constructor(rules) {
    this.tiers = rules.tiers || { severe: [], moderate: [], mild: [] };
    this.allowlist = new Set((rules.allowlist || []).map(w => w.toLowerCase()));
    this.charMap = rules.charMap || {};

    this.charRegex = new RegExp(
      "[" + Object.keys(this.charMap).map(c => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("") + "]",
      "g"
    );
  }

  normalize(text) {
    return text
      .toLowerCase()
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(this.charRegex, char => this.charMap[char] || char)
      .replace(/(.)\1{2,}/g, "$1$1");
  }

  getSeverity(word) {
    const clean = this.normalize(word);
    if (this.allowlist.has(clean)) return null;

    if (this.tiers.severe.includes(clean)) return "severe";
    if (this.tiers.moderate.includes(clean)) return "moderate";
    if (this.tiers.mild.includes(clean)) return "mild";
    return null;
  }

  censor(text, minLevel = "mild") {
    const rank = { mild: 1, moderate: 2, severe: 3 };
    const threshold = rank[minLevel] || 1;

    return text.replace(/[a-zA-Z0-9@$!|+]+/g, token => {
      const severity = this.getSeverity(token);
      if (severity && rank[severity] >= threshold) {
        return "*".repeat(token.length);
      }
      return token;
    });
  }

  analyze(text) {
    const matches = [];
    let score = 0;
    const weights = { severe: 100, moderate: 50, mild: 10 };

    const tokens = text.match(/[a-zA-Z0-9@$!|+]+/g) || [];
    for (const token of tokens) {
      const severity = this.getSeverity(token);
      if (severity) {
        matches.push({ original: token, severity });
        score += weights[severity];
      }
    }

    return {
      isFlagged: score >= 50,
      score,
      matches
    };
  }
}

// ============================================================================
// Constants and helpers
// ============================================================================
const SEVERITY_RANK = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
};
const SECRET_REFERENCE = /\{\{\s*resolve:secretsmanager:[^{}\s]+\s*\}\}/;
const SECRET_REFERENCE_HINT = "{{resolve:secretsmanager:secret-id:SecretString:json-key}}";
const CREDENTIAL_WORDS = new Set(["token", "tokens", "password", "passwd", "secret", "secrets"]);
const NON_STRING_TYPES = new Set(["number", "integer", "boolean", "array", "object", "null"]);
const MAX_REPORTED_CYCLES = 50;
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
function normaliseToolName(name) {
    return name.toLowerCase().replace(/-/g, "_");
}
/** Splits `apiKey`, `api_key`, `API-KEY` into lower-case words. */
function words(name) {
    return name
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .split(/[^A-Za-z0-9]+/)
        .filter((w) => w.length > 0)
        .map((w) => w.toLowerCase());
}
function upperSnake(name) {
    return words(name).join("_").toUpperCase();
}
function nameLooksLikeCredential(name) {
    const parts = words(name);
    if (parts.some((w) => CREDENTIAL_WORDS.has(w)))
        return true;
    return parts.some((w, i) => w === "api" && parts[i + 1] === "key") || parts.includes("apikey");
}
function typeTokens(type) {
    if (typeof type === "string")
        return [type.toLowerCase()];
    if (Array.isArray(type))
        return type.filter((t) => typeof t === "string").map((t) => t.toLowerCase());
    return [];
}
function isEmptyValue(value) {
    return value === undefined || value === null || value === "";
}
function referencesSecretsManager(value) {
    return typeof value === "string" && SECRET_REFERENCE.test(value);
}
function severityOrder(a, b) {
    return SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
}
/** Own property read that cannot be fooled by the prototype chain. */
function own(record, key) {
    return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}
// ============================================================================
// Analyzer
// ============================================================================
export class ConflictAnalyzer {
    /**
     * Analyze skills for identifier collisions, circular parameter dependencies
     * and credential problems. Never throws.
     */
    analyze(skills, options = {}) {
        const findings = [];
        try {
            const env = options?.env ?? process.env;
            if (!Array.isArray(skills)) {
                findings.push(malformed(["#0"], "The skill list is not an array.", "Pass an array of skill definitions to the analyzer."));
            }
            else {
                this.analyzeList(skills, env, findings);
            }
        }
        catch (error) {
            findings.push(malformed([], `Analysis stopped unexpectedly (${error instanceof Error ? error.name : "unknown error"}).`, "Check that the skill definitions are plain objects and run the analysis again."));
        }
        const conflicts = findings
            .map((finding, index) => ({ finding, index }))
            .sort((a, b) => severityOrder(a.finding, b.finding) || a.index - b.index)
            .map((entry) => entry.finding);
        return { conflicts, hasConflicts: conflicts.length > 0 };
    }
    analyzeList(skills, env, findings) {
        const usable = [];
        skills.forEach((raw, index) => {
            const label = `#${index}`;
            try {
                if (!isRecord(raw)) {
                    findings.push(malformed([label], "The skill definition is not an object.", "Replace it with a skill definition object."));
                    return;
                }
                const id = raw.id;
                if (typeof id !== "string" || id.trim() === "") {
                    findings.push(malformed([label], "The skill has no string `id`.", "Give the skill a unique, non-empty string `id`."));
                    return;
                }
                usable.push({ label, id, skill: raw });
            }
            catch (error) {
                findings.push(unreadable(label, error));
            }
        });
        this.findDuplicateIds(usable, findings);
        this.findToolNameCollisions(usable, findings);
        for (const { id, skill } of usable) {
            try {
                this.findCycles(id, skill, findings);
                this.findCredentialProblems(id, skill, env, findings);
            }
            catch (error) {
                findings.push(unreadable(id, error));
            }
        }
    }
    // --------------------------------------------------------------------------
    // Identifier collisions
    // --------------------------------------------------------------------------
    findDuplicateIds(usable, findings) {
        const counts = new Map();
        for (const { id } of usable)
            counts.set(id, (counts.get(id) ?? 0) + 1);
        for (const [id, count] of counts) {
            if (count < 2)
                continue;
            findings.push({
                type: "duplicate-skill-id",
                severity: "high",
                skillIds: [id],
                detail: `Skill id "${id}" is used by ${count} skills. Later definitions shadow or overwrite earlier ones.`,
                remediation: `Give each skill a unique \`id\`. Rename or remove the duplicate definitions of "${id}".`,
            });
        }
    }
    findToolNameCollisions(usable, findings) {
        const groups = new Map();
        for (const { id, skill } of usable) {
            const metadata = isRecord(skill.metadata) ? skill.metadata : undefined;
            const explicit = metadata === undefined ? undefined : own(metadata, "mcpToolName");
            const tool = typeof explicit === "string" && explicit !== "" ? explicit : id;
            const key = normaliseToolName(tool);
            const group = groups.get(key);
            if (group === undefined)
                groups.set(key, [{ id, tool }]);
            else
                group.push({ id, tool });
        }
        for (const [, group] of groups) {
            if (group.length < 2)
                continue;
            const ids = [...new Set(group.map((entry) => entry.id))];
            const tools = [...new Set(group.map((entry) => entry.tool))];
            // Same id and same tool name: already reported as a duplicate id.
            if (ids.length === 1 && tools.length === 1)
                continue;
            const exact = tools.length === 1;
            findings.push({
                type: "tool-name-collision",
                severity: exact ? "high" : "medium",
                skillIds: ids,
                detail: exact
                    ? `Skills ${quoteList(ids)} all compile to the MCP tool name "${tools[0]}".`
                    : `MCP tool names ${quoteList(tools)} differ only by case or by "-" versus "_", so clients may treat them as the same tool.`,
                remediation: "Give each skill a distinct MCP tool name. Change the skill `id`, or set `metadata.mcpToolName` to a name that is unique ignoring case and `-`/`_`.",
            });
        }
    }
    // --------------------------------------------------------------------------
    // Circular parameter dependencies
    // --------------------------------------------------------------------------
    findCycles(skillId, skill, findings) {
        const params = readParameters(skillId, skill, findings);
        const byName = new Map();
        const aliases = new Map();
        for (const entry of params) {
            if (!byName.has(entry.name))
                byName.set(entry.name, entry);
            if (!aliases.has(entry.key))
                aliases.set(entry.key, entry.name);
        }
        const resolve = (token) => byName.has(token) ? token : aliases.get(token);
        const edges = new Map();
        for (const [name, entry] of byName) {
            const targets = [];
            for (const field of ["dependsOn", "requires"]) {
                const value = own(entry.def, field);
                if (value === undefined || value === null)
                    continue;
                const list = typeof value === "string" ? [value] : Array.isArray(value) ? value : undefined;
                if (list === undefined || list.some((item) => typeof item !== "string")) {
                    findings.push(malformed([skillId], `Parameter "${name}" has a \`${field}\` that is not a string or an array of strings.`, `Set \`${field}\` to a parameter name or an array of parameter names.`));
                    continue;
                }
                for (const item of list) {
                    const target = resolve(item);
                    if (target !== undefined && !targets.includes(target))
                        targets.push(target);
                }
            }
            edges.set(name, targets);
        }
        const state = new Map();
        const stack = [];
        const seen = new Set();
        let reported = 0;
        const visit = (node) => {
            state.set(node, "active");
            stack.push(node);
            for (const next of edges.get(node) ?? []) {
                if (reported >= MAX_REPORTED_CYCLES)
                    break;
                const status = state.get(next);
                if (status === "active") {
                    const cycle = [...stack.slice(stack.indexOf(next)), next];
                    const canonical = canonicalCycle(cycle);
                    if (!seen.has(canonical)) {
                        seen.add(canonical);
                        reported++;
                        const path = cycle.join(" -> ");
                        findings.push({
                            type: "circular-dependency",
                            severity: "high",
                            skillIds: [skillId],
                            detail: cycle.length === 2
                                ? `Parameter "${next}" depends on itself (${path}).`
                                : `Parameters depend on each other in a cycle: ${path}.`,
                            remediation: `Remove one \`dependsOn\`/\`requires\` link in the cycle (${path}) so that parameter dependencies form a directed acyclic graph.`,
                        });
                    }
                }
                else if (status === undefined) {
                    visit(next);
                }
            }
            stack.pop();
            state.set(node, "done");
        };
        for (const name of byName.keys()) {
            if (!state.has(name))
                visit(name);
        }
    }
    // --------------------------------------------------------------------------
    // Credentials
    // --------------------------------------------------------------------------
    findCredentialProblems(skillId, skill, env, findings) {
        const credentials = new Map();
        const add = (entry) => {
            const existing = credentials.get(entry.name);
            if (existing === undefined) {
                credentials.set(entry.name, entry);
                return;
            }
            existing.required = existing.required || entry.required;
            if (isEmptyValue(existing.defaultValue))
                existing.defaultValue = entry.defaultValue;
            existing.envVar = existing.envVar ?? entry.envVar;
        };
        // Parameters are read a second time here, so malformed entries were already
        // reported by findCycles and are skipped silently.
        for (const { name, def } of readParameters(skillId, skill, [])) {
            if (!isCredentialParameter(name, def))
                continue;
            const envVar = own(def, "envVar");
            add({
                name,
                required: own(def, "required") === true,
                defaultValue: own(def, "default") ?? own(def, "defaultValue"),
                envVar: typeof envVar === "string" && envVar !== "" ? envVar : undefined,
            });
        }
        const metadata = isRecord(skill.metadata) ? skill.metadata : undefined;
        const declared = metadata === undefined ? undefined : own(metadata, "credentials");
        for (const entry of readMetadataCredentials(skillId, declared, findings))
            add(entry);
        for (const credential of credentials.values()) {
            const { name } = credential;
            if (!isEmptyValue(credential.defaultValue) && !referencesSecretsManager(credential.defaultValue)) {
                findings.push({
                    type: "hardcoded-credential",
                    severity: "critical",
                    skillIds: [skillId],
                    detail: `Credential "${name}" has a literal default value. The value is not shown here.`,
                    remediation: `Remove the literal default and use an AWS Secrets Manager reference such as ${SECRET_REFERENCE_HINT}. Rotate the exposed credential.`,
                });
                continue;
            }
            if (!credential.required)
                continue;
            if (referencesSecretsManager(credential.defaultValue))
                continue;
            if (hasEnvValue(env, skillId, name, credential.envVar))
                continue;
            findings.push({
                type: "missing-credential",
                severity: "high",
                skillIds: [skillId],
                detail: `Required credential "${name}" has no Secrets Manager reference and no value in the environment.`,
                remediation: `Provide "${name}" through AWS Secrets Manager (set the default to ${SECRET_REFERENCE_HINT} and run with asm-exec), or set it in the environment. Do not hardcode it.`,
            });
        }
    }
}
// ============================================================================
// Internals
// ============================================================================
function quoteList(items) {
    return items.map((item) => `"${item}"`).join(", ");
}
function malformed(skillIds, detail, remediation) {
    return { type: "malformed-skill", severity: "medium", skillIds, detail, remediation };
}
function unreadable(skillId, error) {
    return malformed([skillId], `The skill definition could not be read (${error instanceof Error ? error.name : "unknown error"}).`, "Make sure the skill is a plain object with plain data properties.");
}
/** Rotates a cycle (without its repeated last node) to start at its smallest name. */
function canonicalCycle(cycle) {
    const ring = cycle.slice(0, -1);
    let best = 0;
    ring.forEach((node, i) => {
        if (node < ring[best])
            best = i;
    });
    return [...ring.slice(best), ...ring.slice(0, best)].join("\u0000");
}
function hasEnvValue(env, skillId, name, envVar) {
    const candidates = envVar !== undefined
        ? [envVar]
        : [name, upperSnake(name), `${upperSnake(skillId)}_${upperSnake(name)}`].filter((c) => c !== "");
    return candidates.some((candidate) => {
        const value = Object.prototype.hasOwnProperty.call(env, candidate) ? env[candidate] : undefined;
        return typeof value === "string" && value.trim() !== "";
    });
}
function isCredentialParameter(name, def) {
    const types = typeTokens(own(def, "type"));
    if (types.includes("secret") || types.includes("credential"))
        return true;
    if (own(def, "secret") === true || own(def, "credential") === true)
        return true;
    if (types.some((t) => NON_STRING_TYPES.has(t)))
        return false;
    return nameLooksLikeCredential(name);
}
/** Reads `parameters` in array or map form. Problems are pushed to `findings`. */
function readParameters(skillId, skill, findings) {
    const parameters = skill.parameters;
    if (parameters === undefined || parameters === null)
        return [];
    let pairs;
    if (Array.isArray(parameters)) {
        pairs = parameters.map((def, i) => [
            isRecord(def) && typeof def.name === "string" && def.name !== "" ? def.name : `param${i}`,
            def,
        ]);
    }
    else if (isRecord(parameters)) {
        pairs = Object.entries(parameters);
    }
    else {
        findings.push(malformed([skillId], "`parameters` is neither an array nor an object map.", "Declare `parameters` as an object keyed by parameter name, or as an array of parameter definitions."));
        return [];
    }
    const entries = [];
    for (const [key, def] of pairs) {
        if (!isRecord(def)) {
            findings.push(malformed([skillId], `Parameter "${key}" is not an object.`, "Define each parameter as an object with at least a `type`."));
            continue;
        }
        const name = Array.isArray(parameters) ? key : typeof def.name === "string" && def.name !== "" ? def.name : key;
        entries.push({ key, name, def });
    }
    return entries;
}
/** Reads `metadata.credentials`: array of names/objects, or an object map. */
function readMetadataCredentials(skillId, declared, findings) {
    if (declared === undefined || declared === null)
        return [];
    const bad = () => {
        findings.push(malformed([skillId], "`metadata.credentials` is not an array of names or objects, or an object map.", "List credentials as names (`[\"api_key\"]`), objects (`[{ name, required }]`) or a map keyed by name."));
        return [];
    };
    const fromObject = (name, def) => {
        const envVar = own(def, "envVar");
        return {
            name,
            required: own(def, "required") !== false,
            defaultValue: own(def, "default") ?? own(def, "defaultValue"),
            envVar: typeof envVar === "string" && envVar !== "" ? envVar : undefined,
        };
    };
    const out = [];
    if (Array.isArray(declared)) {
        for (const item of declared) {
            if (typeof item === "string" && item !== "") {
                out.push({ name: item, required: true, defaultValue: undefined, envVar: undefined });
            }
            else if (isRecord(item) && typeof item.name === "string" && item.name !== "") {
                out.push(fromObject(item.name, item));
            }
            else {
                return bad();
            }
        }
        return out;
    }
    if (isRecord(declared)) {
        for (const [name, def] of Object.entries(declared)) {
            if (isRecord(def))
                out.push(fromObject(name, def));
            else if (typeof def === "boolean") {
                out.push({ name, required: def, defaultValue: undefined, envVar: undefined });
            }
            else {
                return bad();
            }
        }
        return out;
    }
    return bad();
}
//# sourceMappingURL=conflict_analyzer.js.map
import { brainLinked } from "./brainLinked";

// Shared public tool metadata. No server credentials, data access, or execution.
export const MAX_TOOL_RESULTS = 10;
export const TOOL_DEFINITIONS = [
  {
    name: "get_inventory_summary",
    title: "Get inventory summary",
    description:
      "Return a read-only summary of the current public Tycoons inventory coverage and freshness.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: "search_properties",
    title: "Search Tycoons properties",
    description:
      "Search the current public Tycoons Investments inventory in Arabic or English. Returns exact matches before clearly labelled alternatives. Units from projects with a reviewed expert card also carry project_expert (key facts, advantage, and a disadvantage to mention only if the client asks). Availability and commercial terms must be reconfirmed.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        query: {
          type: "string",
          minLength: 2,
          maxLength: 300,
          description:
            "Natural-language buyer request containing any known project or developer name, location, budget, unit type, bedrooms, area, delivery, finishing, down-payment, or installment criteria. Send property criteria only: leave out question words such as rent, yield, price, how much, كام, الإيجار, العائد, السعر. Example: for the question \"الإيجار في آي سيتي التجمع كام؟\" send \"آي سيتي التجمع\" and answer the rent question from project_expert.",
        },
        ...(brainLinked ? { project_name: {
          type: "string", minLength: 2, maxLength: 160,
          description: "Optional exact project name or approved alias. Only properties of that verified project can be returned. If unclear, ask the client.",
        }} : {}),
        limit: {
          type: "integer",
          minimum: 1,
          maximum: MAX_TOOL_RESULTS,
          default: 5,
        },
      },
      required: ["query"],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: "get_property_details",
    title: "Get property details",
    description: brainLinked
      ? "Use one current unit_id for verified unit details and payment text, or one exact project_slug for reviewed project facts only. Use company_faq alone for reviewed public company answers. Neither confirms unit availability."
      : "Get the current public details for one Tycoons inventory unit using a current unit_id from search_properties. If the ID is ambiguous, follow the clarification notice and never quote terms. Includes payment_details (confirmed_payment = the confirmed base plan and running offer of this very unit, which beats every other payment text, and then older offers and plans of the project are left out; otherwise live developer offer, project payment plan, reviewed updates). Only if asked for an estimate without confirmed terms or a written instalment, use payment_details.rough_monthly.spoken verbatim when status is ok. Never calculate a missing estimate. Also includes the full project_expert card (payment plans, available units, rent ranges, yield on amount paid until handover, resale, developer facts) when available.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        unit_id: {
          type: "string",
          pattern: "^unit_[a-f0-9]{16}$",
        },
        ...(brainLinked ? {company_faq: {type:"boolean", const:true}, project_slug: {type: "string", minLength: 1, maxLength: 160}} : {}),
      },
      ...(brainLinked ? {oneOf: [{required: ["unit_id"]}, {required: ["project_slug"]}, {required: ["company_faq"]}]} : {required: ["unit_id"]}),
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: "compare_properties",
    title: "Compare properties",
    description:
      "Compare two to five Tycoons inventory units on checked price, area, price per square metre, delivery, finishing, and the shared unit payment result. Confirmed payment must be read whole from payment_details.confirmed_payment.spoken. Do not calculate from partial terms.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        unit_ids: {
          type: "array",
          minItems: 2,
          maxItems: 5,
          uniqueItems: true,
          items: {
            type: "string",
            pattern: "^unit_[a-f0-9]{16}$",
          },
        },
      },
      required: ["unit_ids"],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: "calculate_payment_plan",
    title: "Calculate payment plan",
    description:
      "For a unit_id, return its shared payment result only: confirmed speech, permitted approximate monthly figure, or no estimate. Illustrative arithmetic with explicitly supplied hypothetical inputs is available only with price_egp; never treat it as a developer plan.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        unit_id: {
          type: "string",
          pattern: "^unit_[a-f0-9]{16}$",
        },
        price_egp: {
          type: "number",
          minimum: 100000,
          maximum: 10000000000,
        },
        down_payment_percent: {
          type: "number",
          minimum: 0,
          maximum: 100,
          default: 0,
        },
        down_payment_egp: {
          type: "number",
          minimum: 0,
        },
        installment_years: {
          type: "number",
          exclusiveMinimum: 0,
          maximum: 20,
        },
        payments_per_year: {
          type: "integer",
          enum: [1, 2, 4, 12],
          default: 4,
        },
        balloon_payment_egp: {
          type: "number",
          minimum: 0,
          default: 0,
        },
        fees_egp: {
          type: "number",
          minimum: 0,
          default: 0,
        },
        annual_discount_rate_percent: {
          type: "number",
          minimum: 0,
          maximum: 100,
          default: 0,
          description:
            "Optional user-supplied annual discount rate for an illustrative present-value comparison.",
        },
      },
      oneOf: [
        { required: ["unit_id"], not: { required: ["price_egp"] } },
        { required: ["price_egp", "installment_years"], not: { required: ["unit_id"] } },
      ],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "create_whatsapp_inquiry",
    title: "Create WhatsApp inquiry link",
    description:
      "Create, but do not open or send, a WhatsApp inquiry link containing up to three selected Tycoons units and an optional buyer request.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        unit_ids: {
          type: "array",
          maxItems: 3,
          uniqueItems: true,
          items: {
            type: "string",
            pattern: "^unit_[a-f0-9]{16}$",
          },
        },
        request: {
          type: "string",
          minLength: 2,
          maxLength: 500,
        },
        language: {
          type: "string",
          enum: ["ar", "en"],
          default: "en",
        },
      },
      anyOf: [
        { required: ["unit_ids"] },
        { required: ["request"] },
      ],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
  },
];

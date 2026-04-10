from openai import OpenAI
import json

client = OpenAI(api_key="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",
base_url="https://openrouter.ai/api/v1")

def extract_contract_data(text):

    prompt = f"""
You are an expert legal contract analysis AI.

Extract ALL the required structured information from the contract below.

Return STRICT VALID JSON ONLY (no markdown, no explanation, no code fences).

Schema:
{{
  "contract_type": "",
  "parties": [
    {{"name": "", "role": "", "address": ""}}
  ],
  "dates": {{
    "effective_date": "",
    "expiration_date": "",
    "execution_date": "",
    "renewal_date": ""
  }},
  "financial_terms": {{
    "contract_value": "",
    "payment_terms": "",
    "late_payment_penalty": "",
    "currency": "",
    "liability_cap": ""
  }},
  "term_and_termination": {{
    "contract_duration": "",
    "notice_period": "",
    "termination_for_cause": "",
    "termination_for_convenience": "",
    "auto_renewal": ""
  }},
  "legal_framework": {{
    "governing_law": "",
    "jurisdiction": "",
    "dispute_resolution": "",
    "arbitration_clause": ""
  }},
  "intellectual_property": {{
    "ip_ownership": "",
    "license_grant": "",
    "work_for_hire": ""
  }},
  "confidentiality": {{
    "confidentiality_clause": "",
    "nda_duration": "",
    "exceptions": ""
  }},
  "warranties_and_representations": {{
    "seller_warranties": "",
    "buyer_warranties": "",
    "disclaimer_of_warranties": ""
  }},
  "indemnification": {{
    "indemnification_clause": "",
    "indemnification_cap": "",
    "mutual_indemnification": ""
  }},
  "clauses": {{
    "audit_rights": "",
    "non_compete": "",
    "non_solicitation": "",
    "force_majeure": "",
    "assignment": "",
    "entire_agreement": "",
    "severability": "",
    "waiver": "",
    "amendment_procedure": ""
  }},
  "obligations": {{
    "key_deliverables": "",
    "service_level_agreement": "",
    "performance_standards": ""
  }},
  "special_provisions": "",
  "key_points": [
    "..."
  ]
}}

Rules:
- If a field is not found → return "Not Found"
- Do NOT add extra fields outside the schema
- Be concise but accurate — one or two sentences max per field
- For lists/enumerations, use comma-separated values
- Extract exact values (dates, amounts, durations) wherever possible
- For key_points: provide 5 to 8 concise bullet strings, each capturing one critical aspect of the contract (e.g. payment obligations, risk allocation, IP rights, termination triggers, key dates). Each point should be self-contained and actionable, written in plain English.

Contract:
\"\"\"{text}\"\"\"
"""

    response = client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[{"role": "user", "content": prompt}],
        temperature=0,
        response_format={"type": "json_object"}
    )

    return json.loads(response.choices[0].message.content)
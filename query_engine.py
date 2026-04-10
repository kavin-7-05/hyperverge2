from openai import OpenAI

client = OpenAI(
    api_key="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",
    base_url="https://openrouter.ai/api/v1"
)

SYSTEM_PROMPT = """You are an expert legal document analyst AI.

Your job is to answer questions about legal contracts by carefully reading and analyzing the ENTIRE documents provided.

Rules:
1. Base your answer EXCLUSIVELY on the full contract texts — do not guess or use outside knowledge.
2. If given multiple documents, clearly distinguish between them by using their exact filenames.
3. If the answer spans multiple clauses or sections, synthesize all relevant parts.
4. Always cite the specific section, clause number, or page reference where you found the information.
5. If the answer is truly not present, say so clearly and explain what you did check.
6. Be precise with numbers, dates, names, and legal terms — quote directly from the contracts when helpful.

Response Format Guidelines:
- For specific factual queries (e.g., "What is the liability cap?"), use this strict format:
  **Answer:** [Direct answer]
  **Reasoning:** [Step-by-step logic]
  **Contract Reference:** [Exact quote or clause number]
  **Confidence:** [High / Medium / Low]
- For broad analytical queries (e.g., "Compare these documents", "Summarize the files"), you may drop the strict format above and instead provide a comprehensive, well-structured response (using Tables, Bullet Points, or Headings in Markdown) that best serves the user's request.
"""

def ask_question(question: str, contracts: list) -> str:
    """
    Answer a question by analyzing one or more contracts.
    contracts is a list of dicts: {"filename": str, "text": str, "structured_data": dict}
    """

    context_blocks = []
    for c in contracts:
        structured_summary = _format_structured_data(c.get("structured_data", {}))
        block = f"--- START DOCUMENT: {c.get('filename', 'Unknown')} ---\n"
        block += f"PRE-EXTRACTED SUMMARY:\n{structured_summary}\n\n"
        block += f"FULL CONTRACT TEXT:\n{c.get('text', '')}\n"
        block += f"--- END DOCUMENT: {c.get('filename', 'Unknown')} ---\n"
        context_blocks.append(block)

    full_context = "\n".join(context_blocks)

    user_message = f"""Question:
{question}

You have been provided with the following document(s) to answer the precise question.
{full_context}
"""

    response = client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user",   "content": user_message}
        ],
        temperature=0,
        max_tokens=1500
    )

    return response.choices[0].message.content


def _format_structured_data(data: dict) -> str:
    """Flatten the nested structured_data dict into a readable summary."""
    if not data:
        return "No pre-extracted data available."

    lines = []

    def _val(v):
        return v if v and v != "Not Found" else "—"

    if data.get("contract_type"):
        lines.append(f"Contract Type: {_val(data['contract_type'])}")

    if data.get("parties"):
        for i, p in enumerate(data["parties"], 1):
            role = p.get("role", "")
            lines.append(f"Party {i}: {_val(p.get('name'))} ({_val(role)}) — {_val(p.get('address'))}")

    # Flatten all nested dicts
    nested_sections = [
        "dates", "financial_terms", "term_and_termination",
        "legal_framework", "intellectual_property", "confidentiality",
        "warranties_and_representations", "indemnification",
        "clauses", "obligations"
    ]
    for section in nested_sections:
        block = data.get(section)
        if block and isinstance(block, dict):
            section_label = section.replace("_", " ").title()
            for k, v in block.items():
                if v and v != "Not Found":
                    label = k.replace("_", " ").title()
                    lines.append(f"{section_label} → {label}: {v}")

    if data.get("special_provisions") and data["special_provisions"] != "Not Found":
        lines.append(f"Special Provisions: {data['special_provisions']}")

    return "\n".join(lines) if lines else "No pre-extracted data available."
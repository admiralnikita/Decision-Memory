import json
import logging
import sys
from google import genai
from django.conf import settings

logger = logging.getLogger(__name__)

def _select_model_name(client):
    override = getattr(settings, "GEMINI_MODEL", None)
    if override:
        return override
    if "test" in sys.argv:
        return "gemini-1.5-flash"
    if not client:
        return "gemini-1.5-flash"
    try:
        for model in client.models.list():
            methods = getattr(model, "supported_generation_methods", [])
            if not methods:
                methods = getattr(model, "supported_actions", [])
            if "generateContent" in methods or "generate_content" in methods:
                name = getattr(model, "name", "")
                if name.startswith("models/"):
                    return name.split("models/")[1]
                if name:
                    return name
        logger.error("No Gemini models with generateContent support found.")
    except Exception as e:
        logger.error(f"Failed to list Gemini models: {e}")
    return "gemini-1.5-flash"

try:
    _client = genai.Client(api_key=settings.GEMINI_API_KEY)
    model_name = _select_model_name(_client)
    logger.info(f"Gemini model selected: {model_name}")
except Exception as e:
    logger.error(f"Gemini configuration failed: {e}")
    _client = None
    model_name = "gemini-1.5-flash"

def _clean_markdown_formatting(text: str) -> str:
    """
    Utility to strip Markdown code blocks often returned by LLMs.
    Example: ```json { ... } ``` -> { ... }
    """
    text = text.strip()
    if text.startswith("```json"):
        text = text[7:]
    elif text.startswith("```"):
        text = text[3:]
    if text.endswith("```"):
        text = text[:-3]
    return text.strip()

def generate_content(prompt: str, as_json: bool = False):
    """
    Executes a prompt against Gemini.
    
    Args:
        prompt (str): The fully constructed prompt string (from prompts.py).
        as_json (bool): If True, attempts to clean and parse the result as JSON.

    Returns:
        str | list | dict | None: Parsed JSON, raw string, or None on failure.
    """
    if not _client:
        logger.error("Gemini model is not initialized.")
        return [] if as_json else None

    try:
        response = _client.models.generate_content(
            model=model_name,
            contents=prompt,
        )
        result_text = getattr(response, "text", None)
        if not result_text:
            candidates = getattr(response, "candidates", None)
            if candidates:
                content = getattr(candidates[0], "content", None)
                parts = getattr(content, "parts", None) if content else None
                if parts and getattr(parts[0], "text", None):
                    result_text = parts[0].text
        if not result_text:
            logger.error("Gemini response has no text output.")
            return [] if as_json else None

        if as_json:
            clean_text = _clean_markdown_formatting(result_text)
            return json.loads(clean_text)
        
        return result_text

    except json.JSONDecodeError:
        logger.error("Failed to decode JSON from Gemini response.")
        return [] if as_json else None

    except Exception as e:
        logger.error(f"Gemini API execution error: {e}")
        return [] if as_json else None

from textblob import TextBlob

def analyze_text(text: str) -> tuple[float, str]:
    """Returns (polarity_score, label)."""
    try:
        blob = TextBlob(text)
        score = round(blob.sentiment.polarity, 3)
    except Exception:
        score = 0.0

    if score > 0.1:
        label = "positive"
    elif score < -0.1:
        label = "negative"
    else:
        label = "neutral"

    return score, label

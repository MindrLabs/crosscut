import numpy as np

SIMILARITY_THRESHOLD = 0.35


def area(face):
    return face["bounding_box"]["width"] * face["bounding_box"]["height"]


def largest(faces):
    return max(faces, key=area, default=None)


def similarity(face, target):
    embedding = np.asarray(face["embedding"], dtype=np.float32)
    return float(np.dot(embedding, target))


def most_similar(faces, embedding):
    if not embedding:
        return None

    target = np.asarray(embedding, dtype=np.float32)
    scored = [(similarity(face, target), face) for face in faces]
    matched = [item for item in scored if item[0] >= SIMILARITY_THRESHOLD]
    return max(matched, key=lambda item: item[0])[1] if matched else None

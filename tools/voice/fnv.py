def fnv(text):
    h = 0x811c9dc5
    for b in ' '.join(text.split()).encode('utf-8'):
        h ^= b; h = (h * 0x01000193) & 0xffffffff
    return f'{h:08x}'

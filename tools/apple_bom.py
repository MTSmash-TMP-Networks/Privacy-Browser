"""Read the path tree in an Apple installer bill of materials."""
from struct import unpack_from


def path_info(data):
    def u32(buf, offset=0):
        return unpack_from(">I", buf, offset)[0]

    magic, version, _, index, length, variables, _ = unpack_from(">8s6I", data)
    if magic != b"BOMStore" or version != 1 or index + length > len(data):
        raise ValueError("Invalid Apple BOM header")

    def block(number):
        if not 0 < number < u32(data, index):
            raise ValueError("Invalid BOM block index")
        offset, size = unpack_from(">II", data, index + 4 + number * 8)
        if offset + size > len(data):
            raise ValueError("Incomplete BOM block")
        return data[offset:offset + size]

    roots = {}
    offset = variables + 4
    for _ in range(u32(data, variables)):
        number, size = unpack_from(">IB", data, offset)
        offset += 5
        roots[data[offset:offset + size]] = number
        offset += size

    tree = block(roots[b"Paths"])
    if not tree.startswith(b"tree"):
        raise ValueError("Missing BOM path tree")
    entries = {}
    details = {}
    pending = [u32(tree, 8)]
    visited = set()
    while pending:
        node = pending.pop()
        if node in visited:
            raise ValueError("Cycle in BOM path tree")
        visited.add(node)
        buf = block(node)
        is_leaf, count = unpack_from(">HH", buf)
        for i in range(count):
            child, name_ref = unpack_from(">II", buf, 12 + i * 8)
            if is_leaf:
                raw = block(name_ref)
                name = raw[4:].partition(b"\0")[0].decode()
                entry = block(child)
                ident, metadata = unpack_from(">II", entry)
                entries[ident] = (u32(raw), name)
                block(metadata)
                details[ident] = unpack_from(">II", data, index + 4 + metadata * 8)
            else:
                pending.append(child)

    def full_path(file_id):
        segments = []
        seen = set()
        while file_id:
            if file_id in seen:
                raise ValueError("Cycle in BOM parent hierarchy")
            seen.add(file_id)
            file_id, name = entries[file_id]
            segments.append(name)
        return "/".join(reversed(segments)).removeprefix("./")

    return {full_path(file_id): details[file_id] for file_id in entries}


def paths(data):
    return set(path_info(data))

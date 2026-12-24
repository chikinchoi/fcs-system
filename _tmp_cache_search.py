import os

roots = [
    r"C:\Users\CCK585\AppData\Local\Google\Chrome\User Data\Default\Session Storage",
    r"C:\Users\CCK585\AppData\Local\Google\Chrome\User Data\Default\Local Storage\leveldb",
    r"C:\Users\CCK585\AppData\Roaming\Notion\Session Storage",
    r"C:\Users\CCK585\AppData\Roaming\Notion\Local Storage\leveldb",
    r"C:\Users\CCK585\AppData\Roaming\Notion\Partitions\notion\Session Storage",
    r"C:\Users\CCK585\AppData\Roaming\Notion\Partitions\notion\Local Storage\leveldb",
]
needles = [b"Workflow Engine", b"Workflow_ManagedServer", b"602 or 702", b"ManagedServer_3", b"Engine 21"]
for root in roots:
    print("scan", root, os.path.exists(root))
    if not os.path.exists(root):
        continue
    for name in os.listdir(root):
        if name == "LOCK":
            continue
        path = os.path.join(root, name)
        if not os.path.isfile(path):
            continue
        try:
            data = open(path, "rb").read()
        except Exception as e:
            print(" fail", name, e)
            continue
        found = [n.decode() for n in needles if n in data]
        if found:
            print(" HIT", path, found, len(data))
            text = "".join(chr(b) if 32 <= b < 127 else "\n" for b in data)
            for key in ["Workflow Engine", "Workflow_ManagedServer", "602 or 702"]:
                i = text.find(key)
                if i >= 0:
                    print(text[max(0, i - 120): i + 400])
                    print("---")
print("done")

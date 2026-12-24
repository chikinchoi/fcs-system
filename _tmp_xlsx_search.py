import zipfile
import re
import html

path = r"C:\Users\CCK585\Desktop\Doc\PBRC monthly maintenance\20240218\2024-02-18.xlsx"
with zipfile.ZipFile(path) as z:
    blob = z.read("xl/sharedStrings.xml").decode("utf-8", "ignore")
texts = [html.unescape(t) for t in re.findall(r"<t[^>]*>(.*?)</t>", blob, re.S)]
for t in texts:
    if "wcdcpbrcmdt60" in t or "Workflow/OMM" in t or "PBRC/AdminServer" in t:
        print(repr(t[:800]))
        print("---")

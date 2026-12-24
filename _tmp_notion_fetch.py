import ctypes
from ctypes import wintypes
import os

src = r"C:\Users\CCK585\AppData\Local\Google\Chrome\User Data\Default\Network\Cookies"
GENERIC_READ = 0x80000000
share = 0x00000001 | 0x00000002 | 0x00000004
OPEN_EXISTING = 3
FILE_ATTRIBUTE_NORMAL = 0x80

CreateFileW = ctypes.windll.kernel32.CreateFileW
CreateFileW.argtypes = [
    wintypes.LPCWSTR,
    wintypes.DWORD,
    wintypes.DWORD,
    wintypes.LPVOID,
    wintypes.DWORD,
    wintypes.DWORD,
    wintypes.HANDLE,
]
CreateFileW.restype = wintypes.HANDLE
handle = CreateFileW(src, GENERIC_READ, share, None, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, None)
err = ctypes.windll.kernel32.GetLastError()
print("handle", int(handle) if handle else handle, "last_error", err)

# also try Notion cookies
src2 = r"C:\Users\CCK585\AppData\Roaming\Notion\Network\Cookies"
handle2 = CreateFileW(src2, GENERIC_READ, share, None, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, None)
err2 = ctypes.windll.kernel32.GetLastError()
print("notion handle", int(handle2) if handle2 else handle2, "last_error", err2)

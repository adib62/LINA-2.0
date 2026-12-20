import os

import uvicorn

if __name__=="__main__":
    uvicorn.run(
        "app.main:app",
        host="127.0.0.1",
        port=8000,
        # Muat ulang otomatis cuma buat ngoding: VISION_RELOAD=1
        reload=os.getenv("VISION_RELOAD") == "1"
    )
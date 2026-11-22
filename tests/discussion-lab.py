"""Run H5 discussion checks against the disposable CAMS B1 lab."""
import asyncio
from contextlib import chdir
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys

import httpx
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine
from sqlmodel.ext.asyncio.session import AsyncSession

from app.core.security import create_access_token
from scripts.m2.lab import free_port, process, wait_ready
from tests.factories import assign_president, create_organization, create_student, create_user

ROOT = Path(__file__).resolve().parents[1]


async def run():
    db_url = make_url(os.environ["DATABASE_URL"])
    api = os.environ["LAB_API"]
    gateway = os.environ["LAB_WS"]
    if (not db_url.database.startswith("cams_test_") or os.environ.get("CAMS_ENV_FILE") != "/dev/null"
            or not api.startswith("http://127.0.0.1:") or not gateway.startswith("ws://127.0.0.1:")
            or os.environ.get("LAB_TOPOLOGY") != "b1"):
        raise RuntimeError("Launch only through the disposable loopback B1 lab")

    password = secrets.token_urlsafe(20)
    engine = create_async_engine(db_url)
    try:
        async with AsyncSession(engine, expire_on_commit=False) as db:
            organization = await create_organization(db)
            actors = []
            for role, number in enumerate(range(202601101, 202601105)):
                student_id = str(number)
                user = await create_user(db, email=f"{student_id}@nuist.edu.cn", password=password)
                user.email_verified = True
                student = await create_student(db, user=user, student_id=student_id)
                if role == 0:
                    await assign_president(db, student=student, organization=organization)
                actors.append(dict(login=student_id, id=student.id, token=create_access_token({"sub": user.id})))
            await db.commit()

        manager = {"Authorization": "Bearer " + actors[0]["token"]}
        async with httpx.AsyncClient(base_url=api, trust_env=False) as client:
            res = await client.post("/api/activities", headers=manager, json={
                "org_id": organization.id, "type": "GENERAL", "title": "Synthetic L4 activity",
            })
            activity_id = res.raise_for_status().json()["id"]
            async with engine.begin() as db:
                await db.execute(text("UPDATE activities SET status='PUBLISHED' WHERE id=:id"), {"id": activity_id})
            path = f"/api/activities/{activity_id}/discussion"
            link = (await client.get(path + "/announcement-link", headers=manager)).raise_for_status().json()
            post = (await client.post("/api/posts", headers=manager, json={
                "body": "Synthetic activity announcement\n" + ("Fixture for local browser verification. " * 14) + "\n" + link["announcement_line"],
            })).raise_for_status().json()
            (await client.post(f"/api/posts/{post['id']}/publish", headers=manager, json={
                "expected_version": post["version"],
            })).raise_for_status()

        port = str(free_port())
        origin = "http://127.0.0.1:" + port
        env = dict(PATH=os.environ["PATH"], VITE_API_BASE_URL=origin + "/api",
                   CAMS_LOCAL_API_TARGET=api, CAMS_LOCAL_CHAT_TARGET=gateway.replace("ws:", "http:"))
        command = ["node", "node_modules/@dcloudio/vite-plugin-uni/bin/uni.js",
                   "--host", "127.0.0.1", "--port", port, "--strictPort"]
        browser_env = dict(os.environ)
        if len(sys.argv) > 1:
            browser_env["CAMS_PUPPETEER_MODULE"] = sys.argv[1]
        with chdir(ROOT), process(command, env) as vite:
            wait_ready(origin, vite)
            subprocess.run(["node", str(ROOT / "tests/discussion-lab.mjs")], check=True,
                           input=json.dumps(dict(origin=origin, api=api, actors=actors, password=password,
                                                 activityId=activity_id, postId=post["id"], url=link["url"])),
                           text=True, env=browser_env)
        async with engine.begin() as db:
            assert (await db.scalar(text("SELECT count(*) FROM activity_registrations WHERE activity_id=:id"),
                                    {"id": activity_id})) == 0
            assert (await db.scalar(text("SELECT count(*) FROM activities WHERE id=:id"),
                                    {"id": activity_id})) == 1
        print("PASS: joining creates no registrations and deleting the group preserves the activity")
    finally:
        await engine.dispose()


if __name__ == "__main__":
    sys.exit(asyncio.run(run()))

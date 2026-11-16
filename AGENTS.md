# AGENTS.md

## Git push

Always push over HTTPS using the existing `gh` login. SSH auth for
`~/.ssh/id_ed25519` fails with `agent refused operation`, so use:

```sh
git -c credential.helper='!gh auth git-credential' push https://github.com/chandra-deb/cams-h5.git <branch>
```

Do not change the `origin` remote or switch its protocol.

> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 1j. Build where you can afford it: a small server shouldn't build its own images

> Code at tag [`lesson-1j`](../../../../tree/lesson-1j). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A container image is a stack of **layers**, each one a set of files. Building it and running it are
different jobs. A build downloads every package, writes them all, deletes some and packs the rest.
Running needs only the result.

On a small server the build competes with the thing you are serving: same disk, same memory. So build
on a machine that is thrown away afterwards, test the result there, and let the server download it.
The image moves through a **registry**, a store of images by name and tag. This also gives you
something a local build never does: a name for each version, and so a way back.

## What was built

Two builds without a cache on our server each ended with Docker going down. The second took search
offline for 5 h 11 min. Now GitHub Actions builds the image.

- [`image.yml`](../../../../blob/lesson-1j/.github/workflows/image.yml): on a pull request, build and
  test. On `main`, also publish, under the commit's SHA. The job that may publish builds nothing: it
  loads the file the first job tested and compares the image's id.
- [`smoke.sh`](../../../../blob/lesson-1j/deploy/self-hosted/image/smoke.sh): runs the image through
  the server's own `compose.yaml` with throwaway values: migrate an empty database, ask for health,
  start the crawler's command, stop on SIGTERM with exit code 0.
- [`contents.mjs`](../../../../blob/lesson-1j/deploy/self-hosted/image/contents.mjs): the image is
  public, so this reads every layer. Our own files in it must be the commit's, byte for byte. It also
  fails on `.env` files, credential files and secrets it recognises by name or format. The file's
  header lists what it can't see.
- [`publish.sh`](../../../../blob/lesson-1j/deploy/self-hosted/image/publish.sh): never replaces a
  published commit's image, and moves the `main` tag only forward.
- [`compose.yaml`](../../../../blob/lesson-1j/deploy/self-hosted/compose.yaml): one variable names the
  image. The [`README`](../../../../blob/lesson-1j/deploy/self-hosted/README.md) has the deploy and the
  way back.
- PR: [#95](https://github.com/RubenSousaDinis/jobs-rag/pull/95) (issue #94).

## What was measured

On GitHub's runner (Docker 29.4.2, SSD), with the Node base image already there. The numbers come from
`/proc/diskstats` before and after each command, in
[one run](https://github.com/RubenSousaDinis/jobs-rag/actions/runs/51641238350) with a
[throwaway script](https://github.com/RubenSousaDinis/jobs-rag/blob/c4924660dfb89b892bd7af41b70d790399a8fc55/.github/measure.sh):

| What the machine does | Written to disk | Write requests | Measured / estimated | Command |
|---|---|---|---|---|
| Build the image, no cache | 590 MB | 6,257 | Measured | `docker build --no-cache` |
| Load the finished image from a file | 377 MB | 2,363 | Measured | `docker load` |
| Pull it from the registry | about 280 to 300 MB | not known | Estimated | none: not published yet |

A pull writes each new layer twice: compressed as it arrives (58 MB, measured), then unpacked (223 MB,
from `docker history`). The same sum for the Node base image gives 318 MB, and `docker pull` really
wrote 335 MB. The server may store images in another way than the runner, so its numbers can differ.

So the download still writes about half of what the build does. That is less of a win than we
expected, and we did not measure either one on the server, whose disks are slower. What moves away
completely is the rest of the build: installing every package, including the web app's, to delete
them again in the same step.

The image is 135 MB compressed (measured: `contents.mjs` gzips each layer). The layer with our packages
is 57 of those. It should be new in every build, even when no package changed, because the files get
new dates; we did not compare two builds. The code itself is under 1 MB (measured).

**What lost:**

- *Build a second time in the publishing job.* Simpler, no file to hand over. But the second build
  can differ from the one that was tested: the base image's tag moves.
- *Keep the build cache between runs.* It would keep the package layer identical, so a change in the
  code alone would be a download of about 1 MB (estimated). Not in this PR: it is the next thing to try.

## Pitfalls

- **Deleted is not gone.** We planted a `.env` in one layer and deleted it in the next. `ls` in the
  container said "No such file". The check still found it, because it reads the layers. So can anyone
  who pulls a public image.
- The check failed our own image first: a script with "fixtures" in its name, and an empty
  `test-fixtures` folder. The ignore file said `test-fixtures/**`, which drops the files and keeps the
  folder.
- **`docker compose run` builds when the image is missing**, and it has no `--no-build`. We gave it a
  tag that doesn't exist in the registry. It built the image on the spot and gave it that very name.
  Pull first, then name the image in `.env`.
- A variable typed before one command lasts for one command. The next `docker compose up`, or a
  watchdog, reads `.env` and goes back to the old image.
- The way back covers the code, not the database. Migrations stay applied.
- The tag `main` tells you nothing about what is running. Deploy the SHA.

## Try it

You need Docker. Plant a secret, delete it, and look for it:

```sh
mkdir /tmp/layers && cd /tmp/layers
echo "not-a-real-secret" > planted.txt
printf 'FROM busybox:1.36\nCOPY planted.txt /planted.txt\nRUN rm /planted.txt\n' > Dockerfile
docker build --provenance=false -t layers-demo .
docker run --rm layers-demo ls /planted.txt        # No such file
docker save layers-demo -o image.tar && mkdir out && tar -xf image.tar -C out
find out -type f -exec sh -c 'tar -tf "$1" 2>/dev/null | grep planted' _ {} \;
```

We ran it on GitHub's runner. The last line prints `planted.txt` and `.wh.planted.txt`. The second is how a layer says "deleted".
Then change the Dockerfile so that the copy and the delete can't be seen: what has to happen in one
step? That is why our own Dockerfile installs and removes the web app's packages in a single `RUN`.

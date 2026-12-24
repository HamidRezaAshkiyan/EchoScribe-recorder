# F-Droid preparation

EchoScribe is GPL-3.0-or-later, has no Android INTERNET permission, no proprietary SDKs, and builds its vendored TinyASR Rust engine locally. The model weights are redistributable data; their provenance and license are documented below. The upstream F-Droid team must review both the models and the app's eligibility.

The official F-Droid catalog normally requires at least six months of public active development, unless the app already has demonstrable users or meets another policy exception. See the [inclusion policy](https://f-droid.org/en/docs/Inclusion_Policy/). This repository was created in December 2026; download counts alone do not establish distinct users. A packaging request or merge request is not a listing approval.

## Build from source

Install Android platform 35, Build Tools 35.0.0, OpenJDK 21, zip, and Rustup. The pinned Rust toolchain and target are downloadable before the offline build:

```sh
rustup toolchain install 1.100.1 --profile minimal --target wasm32-unknown-unknown
rm -f docs/tinyasr.wasm                # F-Droid removes the checked-in web binary
bash build-wasm.sh                    # --offline --locked, compiles vendored Rust
UNSIGNED=1 bash build.sh              # needs ANDROID_HOME; no signing secrets
```

The unsigned APK is at `build/EchoScribe-unsigned.apk`. Local builds in two different source directories using the same pinned toolchain produced byte-identical WASM and unsigned APKs; the F-Droid buildserver still needs to prove the released signed APK matches. The official release workflow uses the same source build and Java major version, and runs the worker smoke test. The checked-in WASM is retained only for use by the static web app.

## Model data and licenses

The following assets are byte-for-byte identical (matching Git blob IDs) to the gzip files at [TinyASR revision 27a9038](https://github.com/dkaraush/tinyasr/tree/27a9038d667b49350b529dfcadb45c210f98be75/models); the `.pack` extension avoids Android WebView treating the files as automatic HTTP gzip encoding.

| EchoScribe asset | TinyASR file | Git blob |
| --- | --- | --- |
| docs/fa.tzf.pack | models/fa.tzf.gz | 548616f1c77cf1bc24e23b851b1d4f83310f2871 |
| docs/en-ru-uk.tzf.pack | models/en-ru-uk.tzf.gz | b3c9fc7d8f0270eaeae847dfb85d43e81450308f |
| docs/tinypar.tpar.pack | models/tinypar.tpar.gz | 32979b5bb15f2d83da7d5de3a78cd2c402d41011 |
| android/assets/tinylid.bin.pack | models/tinylid.bin.gz | 80dfd7679551ab9c2e8e4319e77810aeadea3dd8 |
| docs/silero_vad.onnx.pack | models/silero_vad.onnx.gz | a7c248644718ed29544de783889463a292995045 |

TinyASR's upstream README states that its model files are GPL-3.0-or-later; it credits the YODAS v3 dataset (CC BY 3.0) and Silero VAD (MIT, see Silero-LICENSE). Vazirmatn is OFL-1.1 (docs/OFL.txt). Reviewers may require additional upstream training-data provenance. Do not use blanket scanner exceptions for executable code.

## Submission and signing

The example recipe `app.echoscribe.local.yml.in` is intentionally a template: replace the placeholders only after a new tagged release is built using this source-build path. Do not submit v1.2.0 as reproducible: it was built before this change, with the checked-in WASM and different ZIP metadata. Never move the existing v1.2.0 tag.

The recipe opts for [developer-signed reproducible binaries](https://f-droid.org/docs/Reproducible_Builds/), pinning the replacement Android certificate used by v1.2.0. This lets GitHub and F-Droid installations update in place **only if** F-Droid reproduces the APK. If reproducibility fails in F-Droid's build environment, fix the differences before asking them to publish; do not switch signing identities silently. F-Droid does not need the signing private key.

After a future release, put the rendered recipe under `metadata/app.echoscribe.local.yml` in a fork of [fdroiddata](https://gitlab.com/fdroid/fdroiddata), run `fdroid lint app.echoscribe.local`, build with the F-Droid buildserver, and compare the unsigned APK to the published signed APK using F-Droid's verification tools. Submit a GitLab merge request once review eligibility is clear. See [F-Droid's quick start](https://f-droid.org/en/docs/Submitting_to_F-Droid_Quick_Start_Guide/).

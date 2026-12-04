# The whole site as one static image: every <game>/index.html plus the root
# index.html, served by unprivileged nginx on :8080. Built and pushed by
# .gitea/workflows/deploy.yml; deployed by ArgoCD from home-ops
# (kubernetes/orion/manifests/default/games/).
#
# Pinned by digest so a rebuild of the same commit is the same server.
# To update: docker buildx imagetools inspect nginxinc/nginx-unprivileged:1.29-alpine
FROM nginxinc/nginx-unprivileged:1.29-alpine@sha256:0c79d56aee561a1d81c63f00eee5fb5fe29279560cdc55e91425133104c7fbe6

COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
# .dockerignore keeps tests, tooling and repo files out, so a new game folder
# is picked up with no change here.
COPY --chown=root:root . /usr/share/nginx/html/
# deploy/ is in the build context only for the nginx config above.
USER root
RUN rm -rf /usr/share/nginx/html/deploy
USER 101

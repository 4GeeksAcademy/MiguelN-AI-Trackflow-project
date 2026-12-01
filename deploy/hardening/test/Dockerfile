# A throwaway "fresh server" for prove.sh: Ubuntu 24.04 the way many cloud
# providers hand it over (root with a password, SSH accepting it), with the
# TrackFlow ports listening on every interface like a naive deployment.
# Test-only: never deploy this image.
FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update -qq \
    && apt-get install -y -qq --no-install-recommends \
        openssh-server openssh-client ufw iptables sudo sshpass netcat-openbsd iproute2 procps \
    && rm -rf /var/lib/apt/lists/*

# The provider default: root logs in with its password. Named like the file
# cloud-init writes, so the proof shows the hardening drop-in overrides it.
RUN printf 'PermitRootLogin yes\nPasswordAuthentication yes\n' > /etc/ssh/sshd_config.d/50-cloud-init.conf \
    && mkdir -p /run/sshd

# Containers cannot write /proc/sys, which ufw does on enable. Only here, point
# ufw at an empty sysctl file; a real server keeps ufw's defaults.
RUN touch /etc/ufw/sysctl.container.conf \
    && sed -i 's|^IPT_SYSCTL=.*|IPT_SYSCTL=/etc/ufw/sysctl.container.conf|' /etc/default/ufw

COPY entrypoint.sh /entrypoint.sh
RUN chmod 755 /entrypoint.sh
ENTRYPOINT ["/entrypoint.sh"]

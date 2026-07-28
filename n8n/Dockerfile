FROM n8nio/n8n:latest

USER root

# Copy workflow config and init script
COPY n8n_config.json /home/node/n8n-workflow.json
COPY n8n/init-workflow.sh /home/node/init-workflow.sh
RUN chmod +x /home/node/init-workflow.sh

USER node

# Use custom entrypoint that imports workflow then starts n8n
ENTRYPOINT ["/home/node/init-workflow.sh"]

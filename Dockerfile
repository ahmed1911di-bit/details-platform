FROM eclipse-temurin:21-jdk-alpine
WORKDIR /app
COPY srv/ ./src/
RUN javac -d out src/Srv.java src/Kid.java && rm -rf src && adduser -D -H app
COPY site ./site
USER app
CMD ["java","-Xmx220m","-XX:+UseSerialGC","-XX:+ExitOnOutOfMemoryError","-cp","/app/out","Srv","/app/site"]

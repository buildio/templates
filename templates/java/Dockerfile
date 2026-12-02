FROM maven:3.10.2-eclipse-temurin-27 AS build
WORKDIR /app
COPY pom.xml ./
RUN mvn -B -ntp dependency:go-offline
COPY src ./src
RUN mvn -B -ntp verify

FROM eclipse-temurin:27-jre-resolute
WORKDIR /app
ENV HOST=0.0.0.0 PORT=5170 JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=70 -XX:+ExitOnOutOfMemoryError"
COPY --from=build --chown=1000:1000 /app/target/app.jar ./app.jar
USER 1000:1000
EXPOSE 5170
CMD ["java", "-jar", "app.jar"]

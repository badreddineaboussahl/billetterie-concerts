FROM eclipse-temurin:21-jdk AS build

WORKDIR /app/billetterie-backend/billetterie-backend

COPY billetterie-backend/billetterie-backend/.mvn .mvn
COPY billetterie-backend/billetterie-backend/mvnw mvnw
COPY billetterie-backend/billetterie-backend/pom.xml pom.xml
COPY billetterie-backend/billetterie-backend/src src
COPY proto /app/proto

RUN chmod +x mvnw \
    && sed -i 's/\r$//' mvnw \
    && ./mvnw -B -DskipTests package

FROM eclipse-temurin:21-jre

WORKDIR /app

COPY --from=build \
    /app/billetterie-backend/billetterie-backend/target/demo-0.0.1-SNAPSHOT.jar \
    app.jar

EXPOSE 8080

ENTRYPOINT ["java", "-jar", "app.jar"]